import { describe, expect, it } from 'vitest'
import { climateOverview } from '../src/climate-overview'
import { fetchTrend, trendArea, trendPath, trendRange, valueAt } from '../src/climate-trend'
import { generateDashboard } from '../src/strategy'
import { createHass } from '../dev/mock'
import type { HassEntity, HomeAssistant } from '../src/types'

const sensor = (hass: HomeAssistant, id: string, value: number, extra: Record<string, unknown> = {}) => {
  hass.states[id] = { entity_id: id, state: String(value), attributes: { device_class: 'temperature', unit_of_measurement: '°C', state_class: 'measurement', ...extra }, last_changed: '' } as HassEntity
  return id
}

describe('climate trend', () => {
  it("picks the room's own sensor, not a device's chip or what the thermostat regulates to", () => {
    const hass = createHass(true)
    hass.areas.office = { area_id: 'office', name: 'Office' }
    hass.areas.den = { area_id: 'den', name: 'Den' }
    hass.states['climate.office'] = { entity_id: 'climate.office', state: 'heat', attributes: { current_temperature: 20.4, temperature: 21 }, last_changed: '' }
    const office = [
      'climate.office',
      sensor(hass, 'sensor.office_switch_device_temperature', 20.5),
      sensor(hass, 'sensor.vthermostat_office_geregelte_temperatur', 20.4),
      sensor(hass, 'sensor.office_fridge_temperature', 20.4, { friendly_name: 'Kühlschrank' }),
      sensor(hass, 'sensor.office_ht_temperature', 20.3),
      sensor(hass, 'sensor.office_no_statistics', 20.4, { state_class: undefined }),
    ]
    const den = [sensor(hass, 'sensor.den_temperature', 18)]
    const o = climateOverview(hass, [{ area: 'office', entities: office }, { area: 'den', entities: den }])!
    expect(o.rooms.find(r => r.area === 'office')!.sensor).toBe('sensor.office_ht_temperature')
    expect(o.rooms.find(r => r.area === 'den')!.sensor).toBe('sensor.den_temperature')
  })

  it('asks for five-minute means of the last day and keeps series of two points or more', async () => {
    const now = Date.parse('2026-12-09T12:00:00Z')
    let asked: Record<string, unknown> = {}
    const hass = {
      callWS: async (msg: Record<string, unknown>) => {
        asked = msg
        return { 'sensor.a': [{ start: now - 600_000, mean: 20 }, { start: now - 300_000, mean: 20.5 }], 'sensor.b': [{ start: now - 300_000, mean: 18 }] }
      },
    } as unknown as HomeAssistant
    const series = await fetchTrend(hass, ['sensor.a', 'sensor.b'], now)
    expect(asked).toMatchObject({ type: 'recorder/statistics_during_period', period: '5minute', types: ['mean'], statistic_ids: ['sensor.a', 'sensor.b'] })
    expect(asked.start_time).toBe('2026-12-08T12:00:00.000Z')
    expect(series).toEqual({ 'sensor.a': [[now - 600_000, 20], [now - 300_000, 20.5]] })
  })

  it('reads a value at a moment, spans the comfortable band and breaks the line at gaps', () => {
    const series: [number, number][] = [[0, 19], [300_000, 19.5], [600_000, 20], [4_200_000, 21]]
    expect(valueAt(series, -1)).toBeUndefined()
    expect(valueAt(series, 450_000)).toBe(19.5)
    expect(valueAt(series, 9_000_000)).toBe(21)
    expect(trendRange([series], [20, 23])).toEqual([18, 24])
    expect(trendRange([[[0, 21]]], [20, 22])).toEqual([19, 23])
    const d = trendPath(series, 0, 4_200_000, [18, 24])
    expect(d.match(/M/g)).toHaveLength(2)
    expect(trendArea(series, 0, 4_200_000, [18, 24])).toMatch(/^M0\.0,.*L1000\.0,100L0\.0,100Z$/)
  })

  it('is on the climate page unless turned off', async () => {
    const card = async (config: Record<string, unknown>) => {
      const { views } = await generateDashboard({ type: 'custom:harmony-strategy', ...config }, createHass(true))
      return (views.find(v => v.path === 'climate')!.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards).find(c => c.type === 'custom:ad-climate-rooms')!
    }
    expect((await card({})).trend).toBeUndefined()
    expect((await card({ climate_trend: false })).trend).toBe(false)
  })
})
