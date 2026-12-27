import { describe, expect, it } from 'vitest'
import { armService, leaveTargets, nightAlarm, nightCheck, nightFixes, snapshotOf } from '../src/good-night'
import { generateDashboard } from '../src/strategy'
import { createHass } from '../dev/mock'
import type { HomeAssistant } from '../src/types'

type Spec = { state: string; attributes?: Record<string, unknown>; area?: string; device?: string; platform?: string }

function hassWith(states: Record<string, Spec>): HomeAssistant {
  return {
    states: Object.fromEntries(Object.entries(states).map(([id, s]) => [id, { entity_id: id, state: s.state, attributes: s.attributes ?? {} }])),
    entities: Object.fromEntries(Object.entries(states).map(([id, s]) => [id, {
      entity_id: id, area_id: s.area ?? null, ...(s.device ? { device_id: s.device } : {}), ...(s.platform ? { platform: s.platform } : {}),
    }])),
    devices: {}, areas: { buro: { area_id: 'buro', name: 'Büro' }, flur: { area_id: 'flur', name: 'Flur' } },
    themes: { darkMode: true }, language: 'de', callService: async () => undefined,
  } as unknown as HomeAssistant
}

describe('good-night check', () => {
  const hass = hassWith({
    'light.buro': { state: 'on', area: 'buro' },
    'light.flur': { state: 'off', area: 'flur' },
    // A light group stands for its members
    'light.alle': { state: 'on', attributes: { entity_id: ['light.buro', 'light.flur'] }, area: 'flur' },
    'cover.buro_rollo': { state: 'open', area: 'buro' },
    'cover.garage': { state: 'open', attributes: { device_class: 'garage' }, area: 'flur', device: 'gate' },
    'binary_sensor.garage_kontakt': { state: 'on', attributes: { device_class: 'garage_door' }, area: 'flur', device: 'gate' },
    'cover.flur_rollo': { state: 'closed', area: 'flur' },
    'lock.haustur': { state: 'unlocked', area: 'flur' },
    'media_player.sonos': { state: 'playing', area: 'buro' },
    'media_player.tv': { state: 'on', attributes: { supported_features: 256 }, area: 'buro' },
    'media_player.cast': { state: 'idle', area: 'buro' },
    'binary_sensor.buro_fenster': { state: 'on', attributes: { device_class: 'window' }, area: 'buro' },
    // A thermostat's own window detection and Versatile Thermostat's repeat the real window
    'climate.trv': { state: 'heat', area: 'buro', device: 'trv' },
    'binary_sensor.trv_window_open': { state: 'on', attributes: { device_class: 'window' }, area: 'buro', device: 'trv' },
    'binary_sensor.vtherm_fenster': { state: 'on', attributes: { device_class: 'window' }, area: 'buro', platform: 'versatile_thermostat' },
  })

  it('finds what is still on or open, each with its fix', () => {
    const sections = nightCheck(hass, {})
    const view = Object.fromEntries(sections.map(s => [s.key, s.items.map(i => `${i.entity}${i.fix ? ` ${i.fix.domain}.${i.fix.service}` : ''}`)]))
    expect(view).toEqual({
      lights: ['light.buro light.turn_off'],
      covers: ['cover.buro_rollo cover.close_cover', 'cover.garage cover.close_cover'],
      locks: ['lock.haustur lock.lock'],
      media: ['media_player.sonos media_player.media_pause', 'media_player.tv media_player.turn_off'],
      // The garage's contact repeats the garage door, which has its row
      openings: ['binary_sensor.buro_fenster'],
    })
    expect(nightFixes(sections)).toHaveLength(6)
  })

  it('leaving switches lights and what plays, doors and covers when ticked, and never keeps a lock for Undo', () => {
    const sections = nightCheck(hass, {})
    expect(leaveTargets(sections, { covers: false, locks: false }).map(i => i.entity))
      .toEqual(['light.buro', 'media_player.sonos', 'media_player.tv'])
    const all = leaveTargets(sections, { covers: true, locks: true })
    expect(all.map(i => i.entity)).toContain('lock.haustur')
    expect(snapshotOf(all)).toEqual(['light.buro', 'cover.buro_rollo', 'cover.garage', 'media_player.sonos', 'media_player.tv'])
  })

  it('keeps to the dashboard\'s rooms', () => {
    expect(nightCheck(hass, { areas: ['flur'] }).map(s => s.key)).toEqual(['covers', 'locks'])
  })

  it('has nothing to say when all is off and closed', () => {
    expect(nightCheck(hassWith({ 'light.buro': { state: 'off', area: 'buro' } }), {})).toEqual([])
  })
})

describe('good-night alarm', () => {
  const panel = (state: string, attributes: Record<string, unknown>) => hassWith({ 'alarm_control_panel.haus': { state, attributes, area: 'flur' } })

  it('arms the only panel at night when it can, else at home, never away by itself', () => {
    expect(nightAlarm(panel('disarmed', { supported_features: 7, code_format: 'number' }), {}))
      .toEqual({ entity: 'alarm_control_panel.haus', mode: 'armed_night', code: true, armed: false })
    expect(nightAlarm(panel('disarmed', { supported_features: 3 }), {})?.mode).toBe('armed_home')
    expect(nightAlarm(panel('disarmed', { supported_features: 2 }), {})).toBeUndefined()
    // A panel telling no features is taken to have home
    expect(nightAlarm(panel('disarmed', {}), {})?.mode).toBe('armed_home')
  })

  it('knows a panel armed already and one that arms without its code', () => {
    expect(nightAlarm(panel('armed_home', { supported_features: 1 }), {})?.armed).toBe(true)
    expect(nightAlarm(panel('disarmed', { supported_features: 1, code_format: 'number', code_arm_required: false }), {})?.code).toBe(false)
  })

  it('takes no panel when there are several and none is set', () => {
    const hass = hassWith({
      'alarm_control_panel.a': { state: 'disarmed', area: 'flur' },
      'alarm_control_panel.b': { state: 'disarmed', area: 'flur' },
    })
    expect(nightAlarm(hass, {})).toBeUndefined()
    expect(nightAlarm(hass, { alarm: 'alarm_control_panel.b', alarm_mode: 'armed_home' })?.entity).toBe('alarm_control_panel.b')
  })

  it('arms away on leaving, when the panel can', () => {
    expect(nightAlarm(panel('disarmed', { supported_features: 7 }), {}, 'leave')?.mode).toBe('armed_away')
    expect(nightAlarm(panel('disarmed', { supported_features: 1 }), {}, 'leave')).toBeUndefined()
  })

  it('names the service for the mode', () => {
    expect(armService('armed_night')).toBe('alarm_arm_night')
    expect(armService('armed_home')).toBe('alarm_arm_home')
  })
})

describe('good-night in the dashboard', () => {
  const cards = (views: any[], path: string) => views.filter(v => v.path === path)
    .flatMap(v => (v.sections ?? []).flatMap((s: any) => s.cards ?? []))
    .flatMap((c: any) => [c, ...(c.cards ?? [])])

  it('puts the button first in Home\'s scenes row and the window on the nav bar', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', good_night: { scene: 'scene.esszimmer_abendessen' } }, createHass(true))
    const scenes = cards(views, 'home').find((c: any) => c.type === 'custom:ad-scenes')
    expect(scenes.good_night.scene).toBe('scene.esszimmer_abendessen')
    // The night scene sits behind the button, not beside it
    expect(scenes.entities).not.toContain('scene.esszimmer_abendessen')
    const nav = cards(views, 'home').find((c: any) => c.type === 'custom:ad-nav-bar')
    expect(nav.good_night).toEqual(scenes.good_night)
  })

  it('leaves "Leave home" alone with good_night: false, and goes with leave_home: false too', async () => {
    const home = async (config: Record<string, unknown>) => cards((await generateDashboard({ type: 'custom:harmony-strategy', ...config }, createHass(true))).views, 'home')
    const onlyLeave = (await home({ good_night: false })).find((c: any) => c.type === 'custom:ad-scenes').good_night
    expect(onlyLeave).toMatchObject({ night: false, leave: true })
    const none = await home({ good_night: false, leave_home: false })
    expect(none.find((c: any) => c.type === 'custom:ad-scenes')?.good_night).toBeUndefined()
    expect(none.find((c: any) => c.type === 'custom:ad-nav-bar').good_night).toBeUndefined()
  })
})
