import { describe, expect, it } from 'vitest'
import { activityIcon, findAreaPresence, percent } from '../src/area-presence'
import { generateDashboard } from '../src/strategy'
import { createHass } from '../dev/mock'
import type { HomeAssistant } from '../src/types'

type Spec = { key: string; device: string; state?: string; area?: string; labels?: string[] }

function hassWith(specs: Record<string, Spec>): HomeAssistant {
  return {
    states: Object.fromEntries(Object.entries(specs).map(([id, s]) => [id, { entity_id: id, state: s.state ?? '1', attributes: {} }])),
    entities: Object.fromEntries(Object.entries(specs).map(([id, s]) => [id, {
      entity_id: id, platform: 'area_occupancy', translation_key: s.key, device_id: s.device, ...(s.area ? { area_id: s.area } : {}), labels: s.labels ?? [],
    }])),
    devices: { wz: { id: 'wz', area_id: 'wohnzimmer' }, floor: { id: 'floor', area_id: null } },
    areas: { wohnzimmer: { area_id: 'wohnzimmer', name: 'Wohnzimmer' } },
    themes: { darkMode: true }, language: 'de', callService: async () => undefined,
  } as unknown as HomeAssistant
}

describe('area occupancy detection', () => {
  const hass = hassWith({
    'binary_sensor.wz_status': { key: 'occupancy_status', device: 'wz', state: 'on' },
    'sensor.wz_probability': { key: 'occupancy_probability', device: 'wz', state: '72.4' },
    'number.wz_threshold': { key: 'threshold', device: 'wz', state: '50' },
    'sensor.wz_activity': { key: 'detected_activity', device: 'wz', state: 'cooking' },
    'sensor.wz_decay': { key: 'decay_status', device: 'wz' },
    'sensor.wz_evidence': { key: 'evidence', device: 'wz' },
    // A floor's device has no room
    'binary_sensor.og_status': { key: 'occupancy_status', device: 'floor' },
  })

  it('finds one card per room device, floors left out, diagnostics in their order', () => {
    expect(findAreaPresence(hass)).toEqual([{
      device: 'wz', area: 'wohnzimmer', status: 'binary_sensor.wz_status', probability: 'sensor.wz_probability',
      threshold: 'number.wz_threshold', activity: 'sensor.wz_activity', details: ['sensor.wz_evidence', 'sensor.wz_decay'],
      entities: ['binary_sensor.wz_status', 'sensor.wz_probability', 'number.wz_threshold', 'sensor.wz_activity', 'sensor.wz_decay', 'sensor.wz_evidence'],
    }])
  })

  it('keeps to the dashboard rooms and leaves hidden ones out', () => {
    expect(findAreaPresence(hass, {}, ['kuche'])).toEqual([])
    expect(findAreaPresence(hass, { entities: ['binary_sensor.wz_status', 'sensor.wz_probability'] })).toEqual([])
  })

  it('reads percentages and activity icons', () => {
    expect(percent('72.4')).toBe(72.4)
    expect(percent('130')).toBe(100)
    expect(percent('unavailable')).toBeUndefined()
    expect(activityIcon('cooking', true)).toBe('mdi:chef-hat')
    expect(activityIcon('something_new', true)).toBe('mdi:account')
    expect(activityIcon(undefined, false)).toBe('mdi:home-outline')
  })

  it('puts the card on the room page and its entities out of the groups', async () => {
    const dashboard = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    const room = dashboard.views.find(v => v.path === 'area-wohnzimmer')!
    const cards = JSON.stringify(room.sections)
    expect(cards).toContain('custom:ad-area-presence')
    expect(cards.match(/sensor\.wohnzimmer_belegungswahrscheinlichkeit/g)?.length).toBe(2)
  })
})
