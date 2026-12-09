// The house at a glance above the climate page's rooms: the average temperature and humidity indoors, every room
// on one scale against a comfortable band, the coldest and the warmest room, and the rooms that stay below what
// their thermostat is set to. Worked out from the rooms the page shows, nothing to set up.
import { ELSEWHERE, roomSummary } from './model'
import { domainOf } from './presentation'
import type { HassEntity, HomeAssistant } from './types'

export interface OverviewRoom {
  area: string
  name: string
  path?: string
  temperature: number
  humidity?: number
  /** What the room's thermostat heats to, when it heats */
  target?: number
  /** The sensor whose statistics tell how warm the room was through the day */
  sensor?: string
}

export interface ClimateOverview {
  unit: string
  temperature: number
  humidity?: number
  rooms: OverviewRoom[]
  coldest: OverviewRoom
  warmest: OverviewRoom
  /** Rooms more than half a degree below their target */
  behind: OverviewRoom[]
  /** The comfortable band, in the rooms' unit */
  comfort: [number, number]
}

/** 20–23 °C feels right in living rooms; in °F the same band */
const COMFORT_C: [number, number] = [20, 23]
const COMFORT_F: [number, number] = [68, 73]
/** Below the target by more than this, a room counts as behind */
const BEHIND = 0.5
const HEATING = new Set(['heat', 'heat_cool', 'auto'])

const num = (value: unknown) => {
  const n = typeof value === 'number' ? value : Number(value)
  return value === null || value === undefined || value === '' || !Number.isFinite(n) ? undefined : n
}

/** The target of the room's first thermostat that heats */
function heatingTarget(climates: HassEntity[]) {
  for (const c of climates) {
    if (!HEATING.has(c.state)) continue
    const target = num(c.attributes.temperature)
    if (target !== undefined) return target
  }
  return undefined
}

/**
 * The overview of the given rooms, outdoor rooms left out; undefined with fewer than two rooms that measure a
 * temperature, where the rooms below say it all.
 */
export function climateOverview(hass: HomeAssistant, rooms: { area: string; path?: string; entities: string[]; outdoor?: boolean }[]): ClimateOverview | undefined {
  const list: OverviewRoom[] = []
  let unit = '°C'
  for (const room of rooms) {
    if (room.outdoor) continue
    const entities = room.entities.map(id => hass.states[id]).filter((e): e is HassEntity => !!e)
    const area = hass.areas[room.area]
    const summary = roomSummary(entities, area, hass.states)
    const climates = entities.filter(e => domainOf(e.entity_id) === 'climate')
    // What the room's card shows large: its thermostat's measurement, else the room's temperature
    const measured = climates.map(c => num(c.attributes.current_temperature)).find(v => v !== undefined)
    const temperature = measured ?? summary.temperature?.value
    if (temperature === undefined) continue
    unit = summary.temperature?.unit ?? String(climates[0]?.attributes.temperature_unit ?? unit)
    const target = heatingTarget(climates)
    const sensor = trendSensor(hass, entities, summary.temperature?.entity, temperature)
    list.push({
      area: room.area, name: area?.name ?? room.area, ...(room.path ? { path: room.path } : {}),
      temperature,
      ...(summary.humidity ? { humidity: summary.humidity.value } : {}),
      ...(target !== undefined ? { target } : {}),
      ...(sensor ? { sensor } : {}),
    })
  }
  if (list.length < 2) return undefined
  const avg = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length
  const humidities = list.map(r => r.humidity).filter((h): h is number => h !== undefined)
  const byTemperature = [...list].sort((a, b) => a.temperature - b.temperature)
  return {
    unit,
    temperature: avg(list.map(r => r.temperature)),
    ...(humidities.length ? { humidity: avg(humidities) } : {}),
    rooms: list,
    coldest: byTemperature[0]!,
    warmest: byTemperature[byTemperature.length - 1]!,
    behind: byTemperature.filter(r => r.target !== undefined && r.temperature < r.target - BEHIND),
    comfort: /F/.test(unit) ? COMFORT_F : COMFORT_C,
  }
}

/** Not the room's air: a device's own chip, what a thermostat regulates to, a battery */
const NOT_ROOM = /device_temp|ger(a|ä)tetemp|geregelt|regulated|batter|cpu|chip|soc_temp/i

/**
 * The room's temperature sensor that HA keeps statistics for: the one the room shows when that is a sensor, else
 * of the room's sensors (not the fridge, not outside, not a device's own temperature) the one that reads closest to
 * what the room shows. A thermostat's own reading is an attribute without statistics.
 */
function trendSensor(hass: HomeAssistant, entities: HassEntity[], shown: HassEntity | undefined, value: number): string | undefined {
  const measured = (e: HassEntity) => domainOf(e.entity_id) === 'sensor' && e.attributes.device_class === 'temperature' && !!e.attributes.state_class
  if (shown && measured(shown)) return shown.entity_id
  const candidates = entities.filter(e => measured(e) && !hass.entities[e.entity_id]?.entity_category &&
    !ELSEWHERE.test(`${e.entity_id} ${e.attributes.friendly_name ?? ''}`) && !NOT_ROOM.test(`${e.entity_id} ${e.attributes.friendly_name ?? ''}`))
    .map(e => ({ e, off: Math.abs(Number(e.state) - value) }))
    .filter(c => Number.isFinite(c.off))
    .sort((a, b) => a.off - b.off)
  return candidates[0]?.e.entity_id
}

/** Where a value sits on the scale, 0–100: the comfortable band in the middle, widened to every room */
export function scaleOf(overview: ClimateOverview): { min: number; max: number; at: (value: number) => number } {
  const [low, high] = overview.comfort
  const temps = overview.rooms.map(r => r.temperature)
  const span = high - low
  const min = Math.floor(Math.min(low - span, ...temps) - 0.5)
  const max = Math.ceil(Math.max(high + span, ...temps) + 0.5)
  return { min, max, at: value => ((value - min) / (max - min)) * 100 }
}
