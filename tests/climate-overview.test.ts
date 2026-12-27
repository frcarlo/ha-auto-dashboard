import { describe, expect, it } from 'vitest'
import { climateOverview, scaleOf } from '../src/climate-overview'
import { generateDashboard } from '../src/strategy'
import { createHass } from '../dev/mock'
import type { HomeAssistant } from '../src/types'

const climateRooms = async (config: Record<string, unknown> = {}, hass = createHass(true)) => {
  const { views } = await generateDashboard({ type: 'custom:harmony-strategy', ...config }, hass)
  const unpack = (c: Record<string, any>): Record<string, any>[] => [c, ...((c.cards as Record<string, any>[] | undefined) ?? []).flatMap(unpack)]
  const cards = (views.find(v => v.path === 'climate')!.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards).flatMap(unpack)
  return cards.find(c => c.type === 'custom:ad-climate-rooms')!
}

const room = (hass: HomeAssistant, area: string, temperature: number, climate?: { state: string; target: number }) => {
  hass.areas[area] = { area_id: area, name: area[0]!.toUpperCase() + area.slice(1) }
  const sensor = `sensor.${area}_temperatur`
  hass.states[sensor] = { entity_id: sensor, state: String(temperature), attributes: { device_class: 'temperature', unit_of_measurement: '°C' }, last_changed: '' }
  const entities = [sensor]
  if (climate) {
    const id = `climate.${area}`
    hass.states[id] = { entity_id: id, state: climate.state, attributes: { current_temperature: temperature, temperature: climate.target }, last_changed: '' }
    entities.push(id)
  }
  return { area, path: `area-${area}`, entities }
}

describe('climate overview', () => {
  it('averages the rooms, names the coldest and the warmest and the rooms below their target', () => {
    const hass = createHass(true)
    const rooms = [
      room(hass, 'flur', 18.5),
      room(hass, 'kueche', 21, { state: 'heat', target: 21 }),
      room(hass, 'bad', 19.2, { state: 'heat', target: 22 }),
      // Off: its target does not count
      room(hass, 'buero', 17, { state: 'off', target: 21 }),
    ]
    const o = climateOverview(hass, rooms)!
    expect(o.temperature).toBeCloseTo((18.5 + 21 + 19.2 + 17) / 4)
    expect(o.coldest.area).toBe('buero')
    expect(o.warmest.area).toBe('kueche')
    expect(o.behind.map(r => r.area)).toEqual(['bad'])
    expect(o.comfort).toEqual([20, 23])
  })

  it('leaves gardens out and needs two rooms to say something', () => {
    const hass = createHass(true)
    const inside = room(hass, 'flur', 20)
    const garden = { ...room(hass, 'garten', 4), outdoor: true }
    expect(climateOverview(hass, [inside, garden])).toBeUndefined()
    const o = climateOverview(hass, [inside, garden, room(hass, 'bad', 22)])!
    expect(o.rooms.map(r => r.area)).toEqual(['flur', 'bad'])
    expect(o.coldest.area).toBe('flur')
  })

  it('stretches the scale around the comfortable band to every room', () => {
    const hass = createHass(true)
    const o = climateOverview(hass, [room(hass, 'flur', 12.3), room(hass, 'bad', 21)])!
    const scale = scaleOf(o)
    expect(scale.min).toBeLessThanOrEqual(12)
    expect(scale.max).toBeGreaterThanOrEqual(26)
    expect(scale.at(scale.min)).toBe(0)
    expect(scale.at(scale.max)).toBe(100)
    expect(scale.at(21)).toBeGreaterThan(scale.at(20))
  })

  it('marks the garden on the climate page and can be turned off', async () => {
    const card = await climateRooms()
    const rooms = card.groups.flatMap((g: any) => g.rooms)
    expect(rooms.find((r: any) => r.area === 'garten')?.outdoor).toBe(true)
    expect(rooms.find((r: any) => r.area === 'wohnzimmer')?.outdoor).toBeUndefined()
    expect(card.overview).toBeUndefined()
    expect((await climateRooms({ climate_overview: false })).overview).toBe(false)
    const o = climateOverview(createHass(true), rooms)!
    expect(o.rooms.some(r => r.area === 'garten')).toBe(false)
    expect(o.rooms.length).toBeGreaterThan(2)
  })
})
