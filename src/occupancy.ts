// When each room was busy over the last hours, for the occupancy card on the security page: every motion, occupancy
// and presence sensor of a room, its stretches "on" from HA's history, merged per room. A room counts as busy while
// any of its sensors is on; short pauses (a motion sensor resting between two detections) don't split a stretch.
import { entityAreaId } from './model'
import { deviceClassOf, domainOf } from './presentation'
import type { HassEntity, HomeAssistant } from './types'

export const OCCUPANCY_CLASSES = ['motion', 'occupancy', 'presence']
/** Hours on the timeline, by default */
export const OCCUPANCY_HOURS = 12
/** Pauses shorter than this join the stretches around them */
const PAUSE = 3 * 60_000

/** What a camera tells apart besides people: animals, cars, parcels say nothing about a room being busy */
const NOT_PEOPLE = /tier|animal|pet|dog|cat|hund|katze|fahrzeug|vehicle|car\b|auto\b|paket|package|parcel/i

export type Stretch = [start: number, end: number]

export interface OccupancyRoom {
  area: string
  name: string
  path?: string
  sensors: string[]
}

/** The sensors that say someone is in a room */
export function isOccupancySensor(e: HassEntity) {
  return domainOf(e.entity_id) === 'binary_sensor' && OCCUPANCY_CLASSES.includes(deviceClassOf(e) ?? '') &&
    !NOT_PEOPLE.test(`${e.entity_id} ${e.attributes.friendly_name ?? ''}`)
}

/** The rooms with such sensors, in the order given */
export function occupancyRooms(hass: HomeAssistant, entities: HassEntity[], areas: { area_id: string; name: string }[], path: (area: string) => string): OccupancyRoom[] {
  const byArea = new Map<string, string[]>()
  for (const e of entities) {
    if (!isOccupancySensor(e)) continue
    const area = entityAreaId(hass, e.entity_id)
    if (!area) continue
    byArea.set(area, [...(byArea.get(area) ?? []), e.entity_id])
  }
  return areas.filter(a => byArea.has(a.area_id)).map(a => ({ area: a.area_id, name: a.name, path: path(a.area_id), sensors: byArea.get(a.area_id)! }))
}

type Row = { s: string; lu?: number; lc?: number }

/** A sensor's stretches "on" between the two times, from its history; one still on runs to the end */
export function sensorStretches(rows: Row[] | undefined, from: number, to: number): Stretch[] {
  const out: Stretch[] = []
  let start: number | undefined
  for (const row of rows ?? []) {
    const at = Math.max(from, ((row.lc ?? row.lu) ?? from / 1000) * 1000)
    if (row.s === 'on') start ??= at
    else if (start !== undefined) {
      if (at > start) out.push([start, Math.min(at, to)])
      start = undefined
    }
  }
  if (start !== undefined && start < to) out.push([start, to])
  return out
}

/** Stretches of several sensors as one: overlapping or with only a short pause between them joined */
export function mergeStretches(stretches: Stretch[], pause = PAUSE): Stretch[] {
  const sorted = [...stretches].sort((a, b) => a[0] - b[0])
  const out: Stretch[] = []
  for (const [start, end] of sorted) {
    const last = out[out.length - 1]
    if (last && start - last[1] <= pause) last[1] = Math.max(last[1], end)
    else out.push([start, end])
  }
  return out
}

export interface RoomOccupancy extends OccupancyRoom {
  stretches: Stretch[]
  /** Someone there now */
  busy: boolean
  /** Since when, while busy; when last, while not */
  since?: number
  last?: number
}

/**
 * The rooms with their stretches: busy ones first (the longest busy on top), then by when someone was there last,
 * rooms without anyone in the hours shown at the end.
 */
export function roomOccupancy(rooms: OccupancyRoom[], history: Record<string, Row[]>, states: Record<string, HassEntity>, from: number, now: number): RoomOccupancy[] {
  return rooms.map(room => {
    const busy = room.sensors.some(id => states[id]?.state === 'on')
    // A sensor on now whose history ends earlier (the answer came before it switched) runs to now
    const stretches = mergeStretches(room.sensors.flatMap(id => {
      const own = sensorStretches(history[id], from, now)
      const on = states[id]?.state === 'on'
      if (on && !own.some(s => s[1] >= now)) {
        const since = Math.max(from, Date.parse(states[id]!.last_changed ?? '') || now)
        own.push([since, now])
      }
      return own
    }))
    const lastStretch = stretches[stretches.length - 1]
    return {
      ...room, stretches, busy,
      ...(busy && lastStretch ? { since: lastStretch[0] } : {}),
      ...(!busy && lastStretch ? { last: lastStretch[1] } : {}),
    }
  }).sort((a, b) => Number(b.busy) - Number(a.busy) ||
    (a.busy ? (a.since ?? now) - (b.since ?? now) : (b.last ?? 0) - (a.last ?? 0)))
}
