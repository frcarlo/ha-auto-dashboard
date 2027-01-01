// What is coming up or wants doing, as chips in the status bar: the bin to put out, a weather warning, a birthday,
// a parcel due today, an appliance that finished, a room that needs air (CO₂ or humidity), a window open while the room heats. The sources are found once by the
// strategy; the card works out from them which chips to show right now.
import { appliancePhase, applianceIcon, type Appliance } from './appliances'
import { ELSEWHERE, entityAreaId, entityIndex, type Hide } from './model'
import { domainOf, entityName } from './presentation'
import { activeWarnings } from './weather'
import type { EventKey, HassEntity, HomeAssistant } from './types'

/** CO₂ in ppm from which a room counts as stuffy */
export const CO2_LIMIT = 1200
/** Relative humidity in % from which a room wants airing */
export const HUMIDITY_LIMIT = 70

export interface EventSources {
  /** Waste collection sensors: date-keyed attributes or a daysTo count */
  waste?: string[]
  /** NINA binary sensors, DWD warning sensors */
  warnings?: string[]
  co2?: string[]
  co2_limit?: number
  /** Humidity sensors indoors: a damp room wants airing too */
  humidity?: string[]
  humidity_limit?: number
  /** Window contacts in the rooms with those sensors: a room with one open is being aired already */
  air_windows?: string[]
  /** Per room its window contacts and thermostats, for "window open, heating on" */
  window_heat?: WindowRoom[]
  /** Calendars searched for today's birthdays */
  birthdays?: string[]
  /** Calendars of parcel services: today's deliveries */
  parcels?: string[]
  /** Parcel Aggregator's sensors (and its carriers'), each with a list of parcels: incoming, awaiting pickup */
  parcel_sensors?: string[]
  appliances?: Appliance[]
}

export type { EventKey } from './types'

const PARCEL = /zustell|deliver|parcel|paket|sendung|lieferung|package|dhl|dpd|hermes|ups\b|gls/i
// Parcel Aggregator and its carrier integrations: incoming parcels, those on their way to a shop and those waiting
// there; not what was sent or already delivered
const PARCEL_SENSOR = /incoming|awaiting_pickup|en_route_to_pickup|eingehend|abhol/i
const PARCEL_NOT = /outgoing|ausgehend|delivered|zugestellt/i
const isParcelSensor = (hass: HomeAssistant, id: string) =>
  domainOf(id) === 'sensor' && Array.isArray(hass.states[id]?.attributes.parcels) && PARCEL_SENSOR.test(id) && !PARCEL_NOT.test(id)
const WASTE = /waste|abfall|m(ü|u|ue)ll|tonne|bin\b/i
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/

const isWasteSensor = (hass: HomeAssistant, id: string) => {
  const e = hass.states[id]
  if (!e || domainOf(id) !== 'sensor') return false
  const fromWcs = hass.entities[id]?.platform === 'waste_collection_schedule'
  const dated = Object.keys(e.attributes).some(k => DATE_KEY.test(k)) || typeof e.attributes.daysTo === 'number'
  return dated && (fromWcs || WASTE.test(`${id} ${entityName(e)}`))
}

const isCurrentWarning = (hass: HomeAssistant, id: string) => {
  const e = hass.states[id]
  const entry = hass.entities[id]
  if (!e) return false
  // DWD: the current level, not the advance one (which repeats tomorrow's)
  if (entry?.platform === 'dwd_weather_warnings' || (domainOf(id) === 'sensor' && e.attributes.warning_count !== undefined && e.attributes.region_name !== undefined)) {
    return !/advance|vorwarn|vorab/i.test(`${id} ${entry?.translation_key ?? ''}`)
  }
  // NINA: one binary sensor per warning slot
  return domainOf(id) === 'binary_sensor' && (entry?.platform === 'nina' || (e.attributes.device_class === 'safety' && /warn/i.test(`${id} ${entityName(e)}`)))
}

/**
 * Where the chips come from, for the whole house: waste, warnings, birthdays and parcels don't belong to a room;
 * CO₂ and appliances are limited to the dashboard's rooms by the caller. Chips hidden on the dashboard are left out.
 */
export function findEventSources(
  hass: HomeAssistant,
  opts: {
    hide?: Hide; co2?: string[]; humidity?: string[]; air_windows?: string[]; window_heat?: WindowRoom[]; appliances?: Appliance[]; warnings?: string[]
    co2_limit?: number; humidity_limit?: number; skipCalendars?: Set<string>; hidden?: string[]
  } = {},
): EventSources | undefined {
  const hide = opts.hide ?? {}
  const off = (key: EventKey) => opts.hidden?.includes(key)
  const ids = entityIndex(hass, hide.labels).all.filter(id => !hide.entities?.includes(id) && hass.states[id])
  const calendars = hide.domains?.includes('calendar') ? [] : ids.filter(id => domainOf(id) === 'calendar' && !opts.skipCalendars?.has(id))
  const parcelSensors = ids.filter(id => isParcelSensor(hass, id))
  // The sensors know every parcel the calendar of the same integration would show today, and more
  const sensorPlatforms = new Set(parcelSensors.map(id => hass.entities[id]?.platform).filter(Boolean))
  const parcels = calendars.filter(id => PARCEL.test(`${id} ${entityName(hass.states[id])}`))
  const parcelCalendars = parcels.filter(id => !sensorPlatforms.has(hass.entities[id]?.platform))
  const out: EventSources = {
    waste: off('waste') ? [] : ids.filter(id => isWasteSensor(hass, id)),
    warnings: off('warning') ? [] : opts.warnings?.length ? opts.warnings.filter(id => hass.states[id]) : ids.filter(id => isCurrentWarning(hass, id)),
    co2: off('co2') ? [] : opts.co2 ?? [],
    humidity: off('co2') ? [] : opts.humidity ?? [],
    air_windows: off('co2') ? [] : opts.air_windows ?? [],
    window_heat: off('window_heat') ? [] : opts.window_heat ?? [],
    birthdays: off('birthday') ? [] : calendars.filter(id => !parcels.includes(id)),
    parcels: off('parcel') ? [] : parcelCalendars,
    parcel_sensors: off('parcel') ? [] : parcelSensors,
    appliances: off('appliance') ? [] : opts.appliances ?? [],
  }
  const kept = Object.fromEntries(Object.entries(out).filter(([, v]) => Array.isArray(v) && v.length)) as EventSources
  if (!Object.keys(kept).length) return undefined
  // Windows alone want no chip
  if (!kept.co2 && !kept.humidity) delete kept.air_windows
  if (!Object.keys(kept).length) return undefined
  return {
    ...kept,
    ...(kept.co2 && opts.co2_limit ? { co2_limit: opts.co2_limit } : {}),
    ...(kept.humidity && opts.humidity_limit ? { humidity_limit: opts.humidity_limit } : {}),
  }
}

export interface WindowRoom {
  area: string
  windows: string[]
  climates: string[]
}

/**
 * The rooms that have both a window contact and a thermostat, among the given entities. A thermostat's own window
 * detection (on its device) and Versatile Thermostat's window state are no windows: they stop the heating themselves.
 */
export function windowHeatRooms(hass: HomeAssistant, ids: string[]): WindowRoom[] {
  const windows = new Set(windowContacts(hass, ids))
  const rooms = new Map<string, WindowRoom>()
  const room = (area: string) => rooms.get(area) ?? rooms.set(area, { area, windows: [], climates: [] }).get(area)!
  for (const id of ids) {
    const area = entityAreaId(hass, id)
    if (!area || !hass.states[id]) continue
    if (domainOf(id) === 'climate') room(area).climates.push(id)
    else if (windows.has(id)) room(area).windows.push(id)
  }
  return [...rooms.values()].filter(r => r.windows.length && r.climates.length)
}

/** The window contacts among the given entities, without a thermostat's own window detection or Versatile Thermostat's */
export function windowContacts(hass: HomeAssistant, ids: string[]) {
  const thermostatDevices = new Set(ids.filter(id => domainOf(id) === 'climate').map(id => hass.entities[id]?.device_id).filter(Boolean))
  return ids.filter(id => {
    const entry = hass.entities[id]
    return domainOf(id) === 'binary_sensor' && hass.states[id]?.attributes.device_class === 'window' &&
      entry?.platform !== 'versatile_thermostat' && !(entry?.device_id && thermostatDevices.has(entry.device_id))
  })
}

const HEAT_MODES = ['heat', 'auto', 'heat_cool']

/** Heating right now: what the thermostat says it does, else a heat mode with the target above the room */
export function isHeating(e?: HassEntity) {
  if (!e) return false
  const { hvac_action: action, temperature, current_temperature: current } = e.attributes
  if (typeof action === 'string') return action === 'heating' || action === 'preheating'
  return HEAT_MODES.includes(e.state) && typeof temperature === 'number' && typeof current === 'number' && temperature > current
}

export interface HeatLoss {
  area?: string
  /** The open windows */
  windows: string[]
  /** The thermostat that heats, opened by a tap */
  climate: string
}

/** Rooms with a window open while their heating runs */
export function heatLossRooms(hass: HomeAssistant, rooms: WindowRoom[] = []): HeatLoss[] {
  return rooms.flatMap(r => {
    const windows = r.windows.filter(id => hass.states[id]?.state === 'on')
    const climate = r.climates.find(id => isHeating(hass.states[id]))
    return windows.length && climate ? [{ area: hass.areas[r.area]?.name, windows, climate }] : []
  })
}

/** CO₂ sensors in ppm among the given entities */
export const co2Sensors = (hass: HomeAssistant, ids: string[]) =>
  ids.filter(id => domainOf(id) === 'sensor' && hass.states[id]?.attributes.device_class === 'carbon_dioxide' && hass.states[id]?.attributes.unit_of_measurement === 'ppm')

/** Relative humidity sensors in % among the given entities; one in a fridge or outdoors says nothing about the room */
export const humiditySensors = (hass: HomeAssistant, ids: string[]) =>
  ids.filter(id => domainOf(id) === 'sensor' && hass.states[id]?.attributes.device_class === 'humidity' && hass.states[id]?.attributes.unit_of_measurement === '%' &&
    !ELSEWHERE.test(`${id} ${hass.states[id]?.attributes.friendly_name ?? ''}`))

// ── What to show now ─────────────────────────────────────

const midnight = (ms: number) => {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}
const dayOf = (key: string) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y!, m! - 1, d!).getTime()
}
const addDays = (ms: number, n: number) => {
  const d = new Date(ms)
  d.setDate(d.getDate() + n)
  return d.getTime()
}

/** The bin chip shows from 15:00 the day before until 9:00 on the day */
const WASTE_FROM_H = 15
const WASTE_UNTIL_H = 9

export interface Pickup {
  day: 'today' | 'tomorrow'
  bins: { name: string; entity: string }[]
}

const cleanBin = (name: string) => name.replace(/^waste collection schedule\s*/i, '').trim()

/** The next collection whose window is open now, with every bin going out that day */
export function wastePickup(hass: HomeAssistant, ids: string[] = [], now: number): Pickup | undefined {
  const today = midnight(now)
  const hour = new Date(now).getHours() + new Date(now).getMinutes() / 60
  const day = hour < WASTE_UNTIL_H ? today : hour >= WASTE_FROM_H ? addDays(today, 1) : undefined
  if (day === undefined) return undefined
  const bins: Pickup['bins'] = []
  for (const id of ids) {
    const e = hass.states[id]
    if (!e) continue
    const dated = Object.entries(e.attributes).filter(([k]) => DATE_KEY.test(k))
    const names = dated.length
      ? dated.filter(([k]) => dayOf(k) === day).flatMap(([, v]) => String(v).split(/\s*,\s*/))
      : typeof e.attributes.daysTo === 'number' && addDays(today, e.attributes.daysTo) === day ? [cleanBin(entityName(e))] : []
    for (const name of names) if (name && !bins.some(b => b.name === name)) bins.push({ name, entity: id })
  }
  return bins.length ? { day: day === today ? 'today' : 'tomorrow', bins } : undefined
}

/** A bin's colour as German households know them; others stay neutral */
export function binColor(name: string): string | undefined {
  const n = name.toLowerCase()
  if (/gelb|yellow|wertstoff|verpack|plastic|plastik/.test(n)) return '#facc15'
  if (/bio|organic|kompost|garden|grün|green waste/.test(n)) return '#a16207'
  if (/papier|paper|pappe|karton|blau|blue/.test(n)) return '#3b82f6'
  if (/glas|glass/.test(n)) return '#22c55e'
  if (/rest|grau|gray|grey|schwarz|black|general|haus/.test(n)) return '#9ca3af'
  return undefined
}

export interface CalendarHit {
  calendar: string
  title: string
}

const BIRTHDAY = /geburtstag|birthday|compleanno|cumpleaños|anniversaire|verjaardag|🎂/i

/** Who has a birthday, from event titles like "Geburtstag Margit", "Margit's birthday" or "🎂 Margit" */
export function birthdayName(title: string): string | undefined {
  if (!BIRTHDAY.test(title)) return undefined
  const name = title
    .replace(/🎂|🎉|🥳/g, ' ')
    .replace(/\b(geburtstag|birthday|compleanno|cumpleaños|anniversaire|verjaardag)\b/gi, ' ')
    .replace(/(^|\s)(von|of|di|de|van|hat|has|happy|alles gute zum)(?=\s|$)/gi, ' ')
    .replace(/['’]s\b/g, '')
    .replace(/[-–—:|(),!]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return name || undefined
}

/** Today's birthdays from the calendars' events, each name once */
export function birthdays(hits: CalendarHit[]): string[] {
  return [...new Set(hits.map(h => birthdayName(h.title)).filter((n): n is string => !!n))]
}

/** A parcel as Parcel Aggregator and its carrier integrations list it in a sensor's parcels attribute */
interface TrackedParcel {
  carrier?: string
  barcode?: string
  sender?: string | null
  status?: string | null
  delivered?: boolean
  planned_from?: string | null
  planned_to?: string | null
}

export type ParcelStage = 'today' | 'pickup' | 'transit'

export interface Parcel {
  stage: ParcelStage
  carrier: string
  sender?: string
  /** The planned delivery window today, as times */
  from?: number
  to?: number
  entity: string
}

const STAGE_RANK: Record<ParcelStage, number> = { today: 0, pickup: 1, transit: 2 }

/**
 * Parcels not yet delivered, each once however many sensors list it (the aggregator's and its carrier's):
 * due today (out for delivery or planned for today), waiting at a shop, or still on its way. Most pressing first.
 */
export function trackedParcels(hass: HomeAssistant, ids: string[] = [], now: number): Parcel[] {
  const today = midnight(now)
  const found = new Map<string, Parcel>()
  for (const id of ids) {
    const list = hass.states[id]?.attributes.parcels
    if (!Array.isArray(list)) continue
    const waiting = /awaiting_pickup|abhol/i.test(id) && !/en_route/i.test(id)
    for (const p of list as TrackedParcel[]) {
      if (!p || p.delivered || p.status === 'delivered') continue
      const from = p.planned_from ? Date.parse(p.planned_from) : NaN
      const to = p.planned_to ? Date.parse(p.planned_to) : NaN
      const stage: ParcelStage = waiting || p.status === 'awaiting_pickup' || p.status === 'ready_for_pickup' ? 'pickup'
        : p.status === 'out_for_delivery' || (Number.isFinite(from) && midnight(from) === today) ? 'today' : 'transit'
      const parcel: Parcel = {
        stage, carrier: p.carrier || '', entity: id,
        ...(p.sender ? { sender: p.sender } : {}),
        ...(stage === 'today' && Number.isFinite(from) ? { from } : {}),
        ...(stage === 'today' && Number.isFinite(to) ? { to } : {}),
      }
      const key = `${p.carrier ?? ''}|${p.barcode ?? found.size}`
      const before = found.get(key)
      if (!before || STAGE_RANK[stage] < STAGE_RANK[before.stage]) found.set(key, parcel)
    }
  }
  return [...found.values()].sort((a, b) => STAGE_RANK[a.stage] - STAGE_RANK[b.stage])
}

export interface AirRoom {
  /** The sensor a tap opens: the CO₂ one when that is over its limit */
  entity: string
  area?: string
  /** CO₂ in ppm, when over the limit */
  co2?: number
  /** Humidity in %, when over the limit */
  humidity?: number
}

/**
 * Rooms that want airing: CO₂ or humidity at or above their limit, unless a window in the room is open already.
 * One entry per room, CO₂ first and the worst first.
 */
export function stuffyRooms(
  hass: HomeAssistant, co2: string[] = [], limit = CO2_LIMIT,
  opts: { humidity?: string[]; humidityLimit?: number; windows?: string[] } = {},
): AirRoom[] {
  const over = (ids: string[], min: number) => ids
    .map(id => ({ id, value: Number(hass.states[id]?.state), area: entityAreaId(hass, id) }))
    .filter(r => Number.isFinite(r.value) && r.value >= min)
    .sort((a, b) => b.value - a.value)
  const aired = new Set((opts.windows ?? []).filter(id => hass.states[id]?.state === 'on').map(id => entityAreaId(hass, id)).filter(Boolean))
  const rooms = new Map<string, AirRoom>()
  // A sensor in no room stands on its own
  const room = (r: { id: string; area?: string }) => {
    const key = r.area ?? r.id
    return rooms.get(key) ?? rooms.set(key, { entity: r.id, area: hass.areas[r.area ?? '']?.name }).get(key)!
  }
  for (const r of over(co2, limit)) room(r).co2 ??= r.value
  for (const r of over(opts.humidity ?? [], opts.humidityLimit ?? HUMIDITY_LIMIT)) room(r).humidity ??= r.value
  return [...rooms.entries()]
    .filter(([key]) => !aired.has(key))
    .map(([, r]) => r)
    .sort((a, b) => (b.co2 ?? -1) - (a.co2 ?? -1) || (b.humidity ?? 0) - (a.humidity ?? 0))
}

/** Appliances that finished and wait to be emptied */
export const finishedAppliances = (hass: HomeAssistant, list: Appliance[] = []) => list.filter(a => appliancePhase(hass, a) === 'finished')

export const applianceChipIcon = (list: Appliance[]) => applianceIcon(list[0]?.kind ?? 'appliance')

/** Warnings that are still on, the most severe first, each headline once */
export function currentWarnings(hass: HomeAssistant, ids: string[] = [], now: number) {
  const seen = new Set<string>()
  return activeWarnings(hass, ids)
    .filter(w => !w.until || !(Date.parse(w.until) <= now))
    .filter(w => !seen.has(w.headline) && !!seen.add(w.headline))
    .sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1))
}

/** "FROST", "Amtliche WARNUNG vor FROST" → "Frost" */
export function warningName(w: { headline: string; name?: string }): string {
  const raw = (w.name ?? w.headline.replace(/^.*\b(warnung vor|warning of|warning for)\s+/i, '')).trim()
  return raw === raw.toUpperCase() ? raw.toLowerCase().replace(/(^|[\s-])\p{L}/gu, s => s.toUpperCase()) : raw
}
