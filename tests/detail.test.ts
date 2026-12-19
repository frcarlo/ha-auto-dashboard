import { describe, expect, it } from 'vitest'
import { timerLeft } from '../src/model'
import type { HassEntity, HomeAssistant } from '../src/types'
import { alarmModes, helperControl, batteryIcon, batteryLevel, deviceButtons, deviceChoices, deviceReadings, doorOf, readingStats } from '../src/detail'
import { onStretches } from '../src/cards/sensor-detail'
import { kelvinRgb } from '../src/cards/light-detail'
import { moreInfoFor } from '../src/more-info'

const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity =>
  ({ entity_id, state, attributes: { friendly_name: entity_id, ...attributes } })

function fakeHass(): HomeAssistant {
  const states = [
    st('lock.tuer', 'locked'),
    st('sensor.tuer_akku', '64', { device_class: 'battery', unit_of_measurement: '%' }),
    st('binary_sensor.tuer_kontakt', 'off', { device_class: 'door' }),
    st('lock.keller', 'locked', { battery_level: 15 }),
    st('binary_sensor.keller_tuer', 'off', { device_class: 'door' }),
    st('binary_sensor.keller_fenster', 'off', { device_class: 'window' }),
    st('lock.garten', 'locked'),
    st('binary_sensor.garten_tor', 'off', { device_class: 'opening' }),
    st('vacuum.robbi', 'docked'),
    st('select.robbi_saugen', 'balanced', { options: ['quiet', 'balanced'] }),
    st('button.robbi_finden', 'unknown'),
    st('button.robbi_identifizieren', 'unknown'),
    st('sensor.robbi_flaeche', '42', { unit_of_measurement: 'm²' }),
    st('sensor.robbi_versteckt', '1'),
    st('switch.robbi_config', 'on'),
  ]
  return {
    states: Object.fromEntries(states.map(s => [s.entity_id, s])),
    entities: {
      'lock.tuer': { entity_id: 'lock.tuer', device_id: 'nuki' },
      'sensor.tuer_akku': { entity_id: 'sensor.tuer_akku', device_id: 'nuki', entity_category: 'diagnostic' },
      'binary_sensor.tuer_kontakt': { entity_id: 'binary_sensor.tuer_kontakt', device_id: 'nuki' },
      'lock.keller': { entity_id: 'lock.keller', area_id: 'keller' },
      'binary_sensor.keller_tuer': { entity_id: 'binary_sensor.keller_tuer', area_id: 'keller' },
      'binary_sensor.keller_fenster': { entity_id: 'binary_sensor.keller_fenster', area_id: 'keller' },
      'lock.garten': { entity_id: 'lock.garten', area_id: 'garten' },
      'binary_sensor.garten_tor': { entity_id: 'binary_sensor.garten_tor', area_id: 'garten' },
      'vacuum.robbi': { entity_id: 'vacuum.robbi', device_id: 'robbi' },
      'select.robbi_saugen': { entity_id: 'select.robbi_saugen', device_id: 'robbi' },
      'button.robbi_finden': { entity_id: 'button.robbi_finden', device_id: 'robbi' },
      'button.robbi_identifizieren': { entity_id: 'button.robbi_identifizieren', device_id: 'robbi' },
      'sensor.robbi_flaeche': { entity_id: 'sensor.robbi_flaeche', device_id: 'robbi' },
      'sensor.robbi_versteckt': { entity_id: 'sensor.robbi_versteckt', device_id: 'robbi', hidden: true },
      'switch.robbi_config': { entity_id: 'switch.robbi_config', device_id: 'robbi', entity_category: 'config' },
    },
    devices: { nuki: { id: 'nuki', area_id: 'flur' }, robbi: { id: 'robbi', area_id: 'flur' } },
    areas: {},
  } as unknown as HomeAssistant
}

describe('detail windows', () => {
  it('ignores missing readings, keeps zero and converts recorder seconds to milliseconds', () => {
    const changes = ['unavailable', ' ', 'unknown', '-2', '0', '8'].map((s, lu) => ({ s, lu }))
    expect(readingStats(changes.slice(0, 3))).toBeUndefined()
    expect(readingStats(changes)).toEqual({ min: -2, max: 8, avg: 2, points: [[3000, -2], [4000, 0], [5000, 8]] })
  })

  it('bounds the curve but uses all samples for statistics and retains its last point', () => {
    const stats = readingStats(Array.from({ length: 1200 }, (_, lu) => ({ s: lu === 1 ? '1200' : '0', lu })))!
    expect(stats.avg).toBe(1)
    expect(stats.max).toBe(1200)
    expect(stats.points).toContainEqual([1000, 1200])
    expect(stats.points.length).toBeLessThanOrEqual(601)
    expect(stats.points.at(-1)).toEqual([1199000, 0])
  })

  it('takes the battery from the entity, else from a battery sensor of its device', () => {
    const hass = fakeHass()
    expect(batteryLevel(hass, hass.states['lock.tuer']!)).toBe(64)
    expect(batteryLevel(hass, hass.states['lock.keller']!)).toBe(15)
    expect(batteryLevel(hass, hass.states['lock.garten']!)).toBeUndefined()
    expect(batteryIcon(64)).toBe('mdi:battery-60')
    expect(batteryIcon(100)).toBe('mdi:battery')
    expect(batteryIcon(2)).toBe('mdi:battery-outline')
  })

  it('finds a lock\'s door on its device, else the one door contact of its room', () => {
    const hass = fakeHass()
    expect(doorOf(hass, 'lock.tuer')?.entity_id).toBe('binary_sensor.tuer_kontakt')
    // A door and a window in the room: which one the lock keeps shut is unclear
    expect(doorOf(hass, 'lock.keller')).toBeUndefined()
    expect(doorOf(hass, 'lock.garten')?.entity_id).toBe('binary_sensor.garten_tor')
  })

  it('shows the device\'s readings, choices and buttons, without hidden, configuration and reset buttons', () => {
    const hass = fakeHass()
    expect(deviceReadings(hass, 'vacuum.robbi').map(e => e.entity_id)).toEqual(['sensor.robbi_flaeche'])
    expect(deviceChoices(hass, 'vacuum.robbi').map(e => e.entity_id)).toEqual(['select.robbi_saugen'])
    expect(deviceButtons(hass, 'vacuum.robbi').map(e => e.entity_id)).toEqual(['button.robbi_finden'])
    // The battery shows on its own, not as a reading
    expect(deviceReadings(hass, 'lock.tuer').map(e => e.entity_id)).toEqual(['binary_sensor.tuer_kontakt'])
  })

  it('turns a sensor\'s day into stretches of on and the times it went on, newest first', () => {
    const now = Date.UTC(2026, 11, 17, 12)
    const s = (h: number) => (now - h * 3_600_000) / 1000
    const { spans, starts } = onStretches([
      { s: 'on', lu: s(30) }, { s: 'off', lu: s(23) },
      { s: 'on', lu: s(12) }, { s: 'off', lu: s(6) },
      { s: 'on', lu: s(1) },
    ], now)
    expect(spans.map(x => [Number(x.left.toFixed(3)), Number(x.width.toFixed(3))])).toEqual([[0, 0.042], [0.5, 0.25], [0.958, 0.042]])
    // The stretch that began yesterday is no start of today
    expect(starts).toEqual([now - 3_600_000, now - 12 * 3_600_000])
  })

  it('opens the camera\'s window with what the camera page knows of it', () => {
    const cameras = [{ entity: 'camera.tuer', name: 'Tür', detections: [{ entity: 'binary_sensor.tuer_person', kind: 'person' as const }] }]
    expect(moreInfoFor({ players: [], details: true, cameras }, 'camera.tuer')).toEqual({ kind: 'card', card: { type: 'custom:ad-camera-detail', entity: 'camera.tuer', camera: cameras[0] } })
    expect(moreInfoFor({ players: [], details: true, cameras }, 'camera.other')).toEqual({ kind: 'card', card: { type: 'custom:ad-camera-detail', entity: 'camera.other' } })
    for (const [id, type] of [['lock.a', 'lock'], ['vacuum.a', 'vacuum'], ['binary_sensor.a', 'sensor']]) {
      expect(moreInfoFor({ players: [], details: true }, id!)).toEqual({ kind: 'card', card: { type: `custom:ad-${type}-detail`, entity: id } })
    }
    expect(moreInfoFor({ players: [], details: true, rules: { binary_sensor: false } }, 'binary_sensor.a')).toBeUndefined()
  })

  it('gives a warm white for low kelvin and a cool one for high', () => {
    const [r1, , b1] = kelvinRgb(2200)
    const [r2, , b2] = kelvinRgb(6500)
    expect(r1).toBe(255)
    expect(b1).toBeLessThan(r1)
    expect(b2).toBeGreaterThan(200)
    expect(r2).toBeGreaterThan(240)
  })
})

describe('detail controls', () => {
  it('only offers supported arm modes and excludes the trigger feature', () => {
    expect(alarmModes(8)).toEqual([])
    expect(alarmModes(1 | 4 | 16 | 32).map(([, mode]) => mode)).toEqual(['home', 'night', 'vacation', 'custom_bypass'])
    expect(alarmModes(2).map(([, mode]) => mode)).toEqual(['away'])
  })

  it('counts down to the finish, stops at zero and keeps a paused value', () => {
    const timer = st('timer.tea', 'active', { finishes_at: new Date(5000).toISOString(), remaining: '0:02:30' })
    expect(timerLeft(timer, 1000)).toBe(4000)
    expect(timerLeft(timer, 6000)).toBe(0)
    expect(timerLeft({ ...timer, state: 'paused' }, 6000)).toBe(150000)
  })

  it('uses the helper mode and the number of choices', () => {
    expect(helperControl(st('number.a', '1', { mode: 'box' }))).toBe('number')
    expect(helperControl(st('input_number.a', '1'))).toBe('range')
    expect(helperControl(st('select.a', '', { options: Array(6) }))).toBe('chips')
    expect(helperControl(st('input_select.a', '', { options: Array(7) }))).toBe('list')
    expect(helperControl(st('input_datetime.a', ''))).toBe('datetime')
  })
})
