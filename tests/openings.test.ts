import { describe, expect, it } from 'vitest'
import { coldOpenings, homeStatus, openFor, outsideTemperature, roomSummary, withoutStations } from '../src/model'
import { nightCheck } from '../src/good-night'
import { generateDashboard } from '../src/strategy'
import { createHass } from '../dev/mock'
import type { HassEntity } from '../src/types'

const now = Date.parse('2026-12-09T12:00:00Z')
const ago = (min: number) => new Date(now - min * 60_000).toISOString()
const contact = (id: string, cls: string, min: number): HassEntity => ({ entity_id: `binary_sensor.${id}`, state: 'on', attributes: { device_class: cls }, last_changed: ago(min) })

describe('open windows and doors', () => {
  const kitchen = contact('kuche_fenster', 'window', 4)
  const office = contact('buero_fenster', 'window', 40)
  const terrace = contact('terrasse_tur', 'door', 20)
  const garage = contact('garage_tor', 'garage_door', 90)

  it('say how long they are open and list the longest first', () => {
    expect(openFor(office, now)).toBe(40 * 60_000)
    expect(openFor({ ...office, last_changed: undefined }, now)).toBeUndefined()
    const chip = homeStatus([kitchen, office, terrace, garage]).find(i => i.key === 'openings')!
    expect(chip.entities.map(e => e.entity_id)).toEqual(['binary_sensor.garage_tor', 'binary_sensor.buero_fenster', 'binary_sensor.terrasse_tur', 'binary_sensor.kuche_fenster'])
  })

  it('count windows and doors open a quarter of an hour on a cold day, not a garage door or a mild day', () => {
    const open = [kitchen, office, terrace, garage]
    expect(coldOpenings(open, { value: 4, unit: '°C' }, now).map(e => e.entity_id)).toEqual(['binary_sensor.buero_fenster', 'binary_sensor.terrasse_tur'])
    expect(coldOpenings(open, { value: 12, unit: '°C' }, now)).toEqual([])
    expect(coldOpenings(open, { value: 41, unit: '°F' }, now)).toHaveLength(2)
    expect(coldOpenings(open, undefined, now)).toEqual([])
  })

  it('leave out petrol stations that are open for business', async () => {
    const hass = createHass(true)
    const station = { ...contact('aral_status', 'opening', 300), attributes: { device_class: 'opening', friendly_name: 'Aral Status' } }
    const real = contact('kuche_kontakt', 'opening', 5)
    hass.states = { ...hass.states, [station.entity_id]: station, [real.entity_id]: real }
    hass.entities = {
      ...hass.entities,
      [station.entity_id]: { entity_id: station.entity_id, area_id: 'kuche', platform: 'tankerkoenig', labels: [] },
      [real.entity_id]: { entity_id: real.entity_id, area_id: 'kuche', platform: 'zha', labels: [] },
    }
    const list = withoutStations(hass, [office, station, real])
    const chip = homeStatus(list).find(i => i.key === 'openings')!
    expect(chip.entities.map(e => e.entity_id)).toEqual(['binary_sensor.buero_fenster', 'binary_sensor.kuche_kontakt'])
    expect(roomSummary(list).status.map(e => e.entity_id)).not.toContain(station.entity_id)
    const night = nightCheck(hass, {}).find(s => s.key === 'openings')!.items.map(i => i.entity)
    expect(night).toContain(real.entity_id)
    expect(night).not.toContain(station.entity_id)
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, hass)
    const security = JSON.stringify(views.find(v => v.path === 'security'))
    expect(security).toContain(real.entity_id)
    expect(security).not.toContain(station.entity_id)
  })

  it('read the temperature outside from a sensor or the weather', () => {
    expect(outsideTemperature({ entity_id: 'sensor.aussen', state: '3.5', attributes: { unit_of_measurement: '°C' } })).toEqual({ value: 3.5, unit: '°C' })
    expect(outsideTemperature({ entity_id: 'weather.home', state: 'sunny', attributes: { temperature: 40, temperature_unit: '°F' } })).toEqual({ value: 40, unit: '°F' })
    expect(outsideTemperature({ entity_id: 'sensor.aussen', state: 'unavailable', attributes: {} })).toBeUndefined()
    expect(outsideTemperature(undefined)).toBeUndefined()
  })

  it("give the status bars the house's own outdoor sensor, else the weather", async () => {
    const bar = async (config: Record<string, unknown>) => {
      const { views } = await generateDashboard({ type: 'custom:harmony-strategy', ...config }, createHass(true))
      return (views[0]!.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards).find(c => c.type === 'custom:ad-status-bar')!
    }
    expect((await bar({})).outside_temperature).toBe('weather.home')
    expect((await bar({ weather_sensors: { temperature: 'sensor.aussen_temperatur' } })).outside_temperature).toBe('sensor.aussen_temperatur')
  })
})
