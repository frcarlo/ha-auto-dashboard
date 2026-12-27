import { describe, expect, it } from 'vitest'
import { isOccupancySensor, mergeStretches, occupancyRooms, roomOccupancy, sensorStretches } from '../src/occupancy'
import { generateDashboard } from '../src/strategy'
import { createHass } from '../dev/mock'
import type { HassEntity } from '../src/types'

const min = 60_000
const from = Date.parse('2026-12-09T00:00:00Z')
const now = from + 12 * 60 * min
const at = (m: number) => (from + m * min) / 1000
const st = (entity_id: string, state: string, device_class: string, extra: Record<string, unknown> = {}): HassEntity =>
  ({ entity_id, state, attributes: { device_class, ...extra }, last_changed: new Date(now - 5 * min).toISOString() })

describe('occupancy', () => {
  it('counts motion, occupancy and presence sensors, not a camera telling animals, cars or parcels', () => {
    expect(isOccupancySensor(st('binary_sensor.bad_bewegung', 'off', 'motion'))).toBe(true)
    expect(isOccupancySensor(st('binary_sensor.buro_praesenz', 'off', 'presence'))).toBe(true)
    expect(isOccupancySensor(st('binary_sensor.einfahrt_fahrzeug', 'off', 'motion'))).toBe(false)
    expect(isOccupancySensor(st('binary_sensor.terrasse_tier', 'off', 'motion'))).toBe(false)
    expect(isOccupancySensor(st('binary_sensor.fenster', 'on', 'window'))).toBe(false)
  })

  it('finds the stretches a sensor was on, one still on running to now', () => {
    const rows = [{ s: 'on', lu: at(-30) }, { s: 'off', lu: at(10) }, { s: 'on', lu: at(100) }, { s: 'off', lu: at(130) }, { s: 'on', lu: at(700) }]
    expect(sensorStretches(rows, from, now)).toEqual([[from, from + 10 * min], [from + 100 * min, from + 130 * min], [from + 700 * min, now]])
    expect(sensorStretches(undefined, from, now)).toEqual([])
  })

  it('joins stretches that overlap or pause only briefly', () => {
    expect(mergeStretches([[10 * min, 20 * min], [0, 12 * min], [22 * min, 30 * min], [40 * min, 50 * min]]))
      .toEqual([[0, 30 * min], [40 * min, 50 * min]])
  })

  it('lists busy rooms first, then by when someone was there last, and says since when', () => {
    const states = {
      'binary_sensor.a': st('binary_sensor.a', 'on', 'motion'),
      'binary_sensor.b': st('binary_sensor.b', 'off', 'motion'),
      'binary_sensor.c': st('binary_sensor.c', 'off', 'motion'),
      'binary_sensor.d': st('binary_sensor.d', 'off', 'occupancy'),
    }
    const rooms = [
      { area: 'never', name: 'Never', sensors: ['binary_sensor.d'] },
      { area: 'early', name: 'Early', sensors: ['binary_sensor.c'] },
      { area: 'late', name: 'Late', sensors: ['binary_sensor.b'] },
      { area: 'busy', name: 'Busy', sensors: ['binary_sensor.a'] },
    ]
    const history = {
      'binary_sensor.a': [{ s: 'off', lu: at(0) }, { s: 'on', lu: at(690) }],
      'binary_sensor.b': [{ s: 'off', lu: at(0) }, { s: 'on', lu: at(600) }, { s: 'off', lu: at(640) }],
      'binary_sensor.c': [{ s: 'off', lu: at(0) }, { s: 'on', lu: at(60) }, { s: 'off', lu: at(90) }],
    }
    const out = roomOccupancy(rooms, history, states, from, now)
    expect(out.map(r => r.area)).toEqual(['busy', 'late', 'early', 'never'])
    expect(out[0]).toMatchObject({ busy: true, since: from + 690 * min })
    expect(out[1]).toMatchObject({ busy: false, last: from + 640 * min })
    expect(out[3]!.stretches).toEqual([])
  })

  it('runs a sensor on now to now even when its history has not caught up', () => {
    const states = { 'binary_sensor.a': st('binary_sensor.a', 'on', 'motion') }
    const [room] = roomOccupancy([{ area: 'a', name: 'A', sensors: ['binary_sensor.a'] }], { 'binary_sensor.a': [{ s: 'off', lu: at(0) }] }, states, from, now)
    expect(room!.stretches).toEqual([[now - 5 * min, now]])
  })

  it('groups the sensors by room and puts the card on the security page unless turned off', async () => {
    const hass = createHass(true)
    const rooms = occupancyRooms(hass, Object.values(hass.states), Object.values(hass.areas), a => `area-${a}`)
    expect(rooms.find(r => r.area === 'wohnzimmer')!.sensors).toContain('binary_sensor.wohnzimmer_praesenz')
    expect(rooms.flatMap(r => r.sensors)).not.toContain('binary_sensor.einfahrt_fahrzeug')
    const card = async (config: Record<string, unknown>) => {
      const { views } = await generateDashboard({ type: 'custom:harmony-strategy', ...config }, createHass(true))
      return (views.find(v => v.path === 'security')!.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards).find(c => c.type === 'custom:ad-occupancy')
    }
    expect((await card({}))?.rooms.length).toBeGreaterThan(2)
    expect((await card({ occupancy_hours: 6 }))?.hours).toBe(6)
    expect(await card({ occupancy: false })).toBeUndefined()
  })
})
