import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectiveRuns, presetSchedule, runsOf, zoneOf, zoneStatus } from '../src/preset-schedule'
import { generateDashboard } from '../src/strategy'
import { createHass } from '../dev/mock'

const cards = (view: any): any[] => (view.sections ?? []).flatMap((s: any) => s.cards ?? [])

describe('preset schedule', () => {
  it('turns blocks into runs until the next block, the last until midnight', () => {
    expect(runsOf([{ start: 1350, preset: 'eco' }, { start: 0, preset: 'eco' }, { start: 450, preset: 'comfort' }])).toEqual([
      { from: 0, to: 450, preset: 'eco' }, { from: 450, to: 1350, preset: 'comfort' }, { from: 1350, to: 1440, preset: 'eco' },
    ])
  })

  it('puts the boost window over eco and comfort, never over frost', () => {
    const day = [{ start: 0, preset: 'eco' }, { start: 360, preset: 'comfort' }, { start: 1320, preset: 'eco' }]
    expect(effectiveRuns(day, [{ start: 330, end: 480 }])).toEqual([
      { from: 0, to: 330, preset: 'eco' },
      { from: 330, to: 480, preset: 'boost', boosted: true },
      { from: 480, to: 1320, preset: 'comfort' },
      { from: 1320, to: 1440, preset: 'eco' },
    ])
    expect(effectiveRuns([{ start: 0, preset: 'frost' }], [{ start: 330, end: 480 }])).toEqual([{ from: 0, to: 1440, preset: 'frost' }])
    // Without a window the plan stays as it is, same presets side by side joined
    expect(effectiveRuns([{ start: 0, preset: 'eco' }, { start: 600, preset: 'eco' }])).toEqual([{ from: 0, to: 1440, preset: 'eco' }])
  })

  it('finds the integration by its own keys, and the zone of a room', () => {
    expect(presetSchedule(createHass(true))).toBeUndefined()
    const hass = createHass(true, { presetSchedule: true })
    const found = presetSchedule(hass)!
    expect(found.zones).toEqual(expect.arrayContaining(['sensor.wohnbereich_preset', 'sensor.bader_preset', 'sensor.schlafzimmer_preset']))
    expect(found.control).toBe('switch.preset_heating_schedule_thermostate_steuern')
    expect(found.boost).toBe('switch.preset_heating_schedule_boost_fenster')
    expect(found.presence).toBe('select.preset_heating_schedule_anwesenheitsmodus')
    expect(zoneOf(hass, found.zones, ['climate.bad'])).toBe('sensor.bader_preset')
    expect(zoneOf(hass, found.zones, ['climate.kuche'])).toBeUndefined()
    expect(presetSchedule(hass, { entities: found.zones })).toBeUndefined()
  })

  describe('status', () => {
    beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 16, 10, 40)) })
    afterEach(() => vi.useRealTimers())

    it('says what the zone does until when, and a hold first', () => {
      const hass = createHass(true, { presetSchedule: true })
      hass.states['sensor.bader_preset'] = { ...hass.states['sensor.bader_preset']!, state: 'eco',
        attributes: { ...hass.states['sensor.bader_preset']!.attributes, next_change: new Date(2026, 11, 16, 19, 0).toISOString(), next_preset: 'comfort', manual: [], kept: [] } }
      expect(zoneStatus(hass, 'sensor.bader_preset')).toEqual({ preset: 'eco', text: 'Eco bis 19:00, dann Komfort' })
      hass.states['sensor.bader_preset']!.attributes.next_change = new Date(2026, 11, 17, 5, 30).toISOString()
      expect(zoneStatus(hass, 'sensor.bader_preset').text).toBe('Eco bis Do 05:30, dann Komfort')
      hass.states['sensor.bader_preset']!.attributes.manual = ['climate.bad']
      expect(zoneStatus(hass, 'sensor.bader_preset', ['climate.bad'])).toMatchObject({ hold: 'manual', text: 'Von Hand verstellt' })
      // Another room's thermostat in the zone is no hold of this room
      expect(zoneStatus(hass, 'sensor.bader_preset', ['climate.gaste_bad']).hold).toBeUndefined()
    })
  })

  it('shows the integration on the climate page in place of the schedule helpers', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true, { presetSchedule: true }))
    const climate = cards(views.find((v: any) => v.path === 'climate')!)
    expect(climate.some(c => c.type === 'custom:ad-schedules')).toBe(false)
    const card = climate.find(c => c.type === 'custom:ad-preset-schedule')!
    expect(card).toMatchObject({ control: 'switch.preset_heating_schedule_thermostate_steuern', presence: 'select.preset_heating_schedule_anwesenheitsmodus' })
    const rooms = climate.find(c => c.type === 'custom:ad-climate-rooms')!.groups.flatMap((g: any) => g.rooms)
    expect(rooms.find((r: any) => r.area === 'bad')).toMatchObject({ zone: 'sensor.bader_preset' })
    expect(rooms.find((r: any) => r.area === 'bad').schedules).toBeUndefined()
    expect(rooms.find((r: any) => r.area === 'schlafzimmer')).toMatchObject({ zone: 'sensor.schlafzimmer_preset' })
    const hidden = await generateDashboard({ type: 'custom:harmony-strategy', hide_domains: ['schedule'] }, createHass(true, { presetSchedule: true }))
    expect(cards(hidden.views.find((v: any) => v.path === 'climate')!).some(c => c.type === 'custom:ad-preset-schedule')).toBe(false)
  })
})
