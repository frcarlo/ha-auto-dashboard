import { describe, expect, it } from 'vitest'
import { fingerprint, shouldRegenerate } from '../src/regenerate'
import type { HomeAssistant } from '../src/types'

const hass = (devices: Record<string, unknown>, entities: Record<string, unknown> = {}, areas: Record<string, unknown> = {}) =>
  ({ devices, entities, areas, floors: {}, states: {} }) as unknown as HomeAssistant

describe('regenerate', () => {
  const device = { id: 'd1', name: 'Plug', area_id: 'kitchen', sw_version: '1.0', modified_at: 1 }
  const entity = { entity_id: 'switch.plug', device_id: 'd1', area_id: null, hidden: false, labels: [] }
  const base = hass({ d1: device }, { 'switch.plug': entity }, { kitchen: { area_id: 'kitchen', name: 'Kitchen', modified_at: 1 } })

  it('stays when only a firmware version or a timestamp changed', () => {
    expect(shouldRegenerate(base, { ...base, devices: { d1: { ...device, sw_version: '1.1', modified_at: 2 } } } as HomeAssistant)).toBe(false)
    expect(shouldRegenerate(base, { ...base, areas: { kitchen: { area_id: 'kitchen', name: 'Kitchen', modified_at: 9 } } } as HomeAssistant)).toBe(false)
    // A new object with the same content
    expect(shouldRegenerate(base, { ...base, entities: { 'switch.plug': { ...entity } } } as HomeAssistant)).toBe(false)
  })

  it('builds anew when a device moves, an entity is hidden, added or gone, or an area is renamed', () => {
    expect(shouldRegenerate(base, { ...base, devices: { d1: { ...device, area_id: 'office' } } } as HomeAssistant)).toBe(true)
    expect(shouldRegenerate(base, { ...base, entities: { 'switch.plug': { ...entity, hidden: true } } } as HomeAssistant)).toBe(true)
    expect(shouldRegenerate(base, { ...base, entities: { ...base.entities, 'light.x': { entity_id: 'light.x' } } } as HomeAssistant)).toBe(true)
    expect(shouldRegenerate(base, { ...base, entities: {} } as HomeAssistant)).toBe(true)
    expect(shouldRegenerate(base, { ...base, areas: { kitchen: { area_id: 'kitchen', name: 'Küche' } } } as HomeAssistant)).toBe(true)
  })

  it('does nothing when the registries are the same objects, and builds when it cannot tell', () => {
    expect(shouldRegenerate(base, { ...base, states: { a: {} } } as unknown as HomeAssistant)).toBe(false)
    expect(shouldRegenerate(undefined, base)).toBe(true)
  })

  it('does not depend on the order of entries or fields', () => {
    expect(fingerprint({ b: { y: 1, x: 2 }, a: { z: 3 } })).toBe(fingerprint({ a: { z: 3 }, b: { x: 2, y: 1 } }))
  })
})
