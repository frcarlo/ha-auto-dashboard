import { describe, expect, it } from 'vitest'
import { generateDashboard } from '../src/strategy'
import { findDeviceCards } from '../src/devices'
import { areaEntities } from '../src/model'
import { createHass } from '../dev/mock'

const roomCards = async (area: string, config: Record<string, unknown> = {}) => {
  const { views } = await generateDashboard({ type: 'custom:harmony-strategy', ...config }, createHass(true))
  const view = views.find(v => v.path === `area-${area}`)!
  return (view.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards)
}

describe('device cards', () => {
  it('make one card of a device with many settings and leave its tiles out', async () => {
    const cards = await roomCards('kuche')
    const devices = cards.filter(c => c.type === 'custom:ad-device')
    expect(devices.map(c => c.device.device)).toEqual(['dev-kaffee'])
    expect(devices[0]!.device.main).toBe('switch.kaffeemaschine_power')
    expect(devices[0]!.area_name).toBe('Küche')
    // Next to the dishwasher, under one heading
    const section = (await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))).views
      .find(v => v.path === 'area-kuche')!.sections as { cards: Record<string, any>[] }[]
    const devicesSection = section.find(s => s.cards.some(c => c.type === 'custom:ad-device'))!
    expect(devicesSection.cards.some(c => c.type === 'custom:ad-appliance')).toBe(true)
    const tiles = cards.filter(c => c.type === 'custom:ad-tile').map(c => c.entity)
    expect(tiles.filter(id => id.includes('kaffeemaschine_'))).toEqual([])
  })

  it('lead a robot vacuum with the vacuum and keep its readings', async () => {
    const [card] = (await roomCards('flur')).filter(c => c.type === 'custom:ad-device')
    expect(card!.device.main).toBe('vacuum.saugroboter')
    expect(card!.device.entities).toEqual(expect.arrayContaining(['select.saugroboter_saugstarke', 'sensor.saugroboter_akku']))
  })

  it('leave devices with one setting, sockets and lights as they are', () => {
    const hass = createHass(true)
    // The PS5 has its power switch and an activity sensor only
    const kids = findDeviceCards(hass, 'kinderzimmer', areaEntities(hass, 'kinderzimmer'))
    expect(kids.some(c => c.device === 'dev-ps5')).toBe(false)
    for (const area of Object.keys(hass.areas)) {
      for (const card of findDeviceCards(hass, area, areaEntities(hass, area))) {
        expect(card.entities.some(id => /^(light|cover|climate|media_player|lock|camera)\./.test(id))).toBe(false)
      }
    }
  })

  it('leave sensors with tuning settings, tuning-only devices and appliances to their own places', () => {
    const hass = createHass(true)
    const add = (device: string, list: [string, string, Record<string, unknown>][]) => {
      hass.devices[device] = { id: device, name: device, area_id: 'kuche' }
      for (const [entity_id, state, attributes] of list) {
        hass.states[entity_id] = { entity_id, state, attributes, last_changed: '' }
        hass.entities[entity_id] = { entity_id, device_id: device, labels: [] }
      }
    }
    // A radar presence sensor: its find switch and sensitivities must not pull its presence into a card
    add('radar', [
      ['binary_sensor.radar_presence', 'on', { device_class: 'presence' }], ['switch.radar_find', 'off', {}],
      ['number.radar_sensitivity', '5', { min: 0, max: 10 }], ['number.radar_timeout', '30', { min: 0, max: 600 }], ['sensor.radar_illuminance', '80', { unit_of_measurement: 'lx' }],
    ])
    // Versatile Thermostat's central configuration: preset temperatures only
    add('central', [
      ['number.central_frost', '7', {}], ['number.central_eco', '17', {}], ['number.central_comfort', '20', {}], ['number.central_boost', '22', {}],
    ])
    const ids = findDeviceCards(hass, 'kuche', areaEntities(hass, 'kuche')).map(c => c.device)
    expect(ids).toContain('dev-kaffee')
    expect(ids).not.toContain('radar')
    expect(ids).not.toContain('central')
    // The dishwasher has its appliance card: what that card leaves over stays tiles, no second card
    expect(findDeviceCards(hass, 'kuche', areaEntities(hass, 'kuche'), new Set(['dev-geschirrspuler'])).map(c => c.device)).not.toContain('dev-geschirrspuler')
  })

  it('can be turned off', async () => {
    const cards = await roomCards('kuche', { device_cards: false })
    expect(cards.some(c => c.type === 'custom:ad-device')).toBe(false)
    expect(cards.some(c => c.type === 'custom:ad-tile' && c.entity === 'select.kaffeemaschine_getrank')).toBe(true)
  })
})
