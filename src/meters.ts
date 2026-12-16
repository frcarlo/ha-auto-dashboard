// Gas and water from HA's energy settings: the meters, their flow sensors and the gas price. How much went through
// today, this month and per hour of the last day comes from HA's statistics (the change of the meter), so it matches
// HA's own energy dashboard. All cards ask together and keep the answer for a while.
import type { HomeAssistant } from './types'

export type MeterKind = 'gas' | 'water'

export interface Meter {
  kind: MeterKind
  /** The meter readings (total), as HA's energy settings name them */
  meters: string[]
  /** Flow sensors, when set */
  rates?: string[]
  /** Price per unit of the meter: a number or a price entity */
  price?: number
  price_entity?: string
}

interface EnergySource {
  type: string
  stat_energy_from?: string
  stat_rate?: string | null
  number_energy_price?: number | null
  entity_energy_price?: string | null
}

/** Gas and water as HA's energy settings have them, keeping only meters that exist */
export function meterSources(hass: HomeAssistant, prefs: { energy_sources?: EnergySource[] } | undefined): Meter[] {
  const out: Meter[] = []
  for (const kind of ['gas', 'water'] as const) {
    const sources = (prefs?.energy_sources ?? []).filter(s => s.type === kind && s.stat_energy_from && hass.states[s.stat_energy_from])
    if (!sources.length) continue
    const rates = sources.map(s => s.stat_rate).filter((id): id is string => !!id && !!hass.states[id])
    const priced = sources.find(s => s.number_energy_price != null || s.entity_energy_price)
    out.push({
      kind, meters: sources.map(s => s.stat_energy_from!),
      ...(rates.length ? { rates } : {}),
      ...(priced?.number_energy_price != null ? { price: priced.number_energy_price } : {}),
      ...(priced?.entity_energy_price ? { price_entity: priced.entity_energy_price } : {}),
    })
  }
  return out
}

// ── Usage from the statistics ─────────────────────────────

export interface Usage {
  /** Since midnight, in the meter's unit */
  today: number
  month: number
  /** Per hour of the last day, oldest first */
  hours: [start: number, change: number][]
}

const STALE_MS = 10 * 60_000
const cache = new Map<string, { at: number; usage: Usage }>()
const loading = new Map<string, Promise<void>>()

const startOfDay = (now: number) => { const d = new Date(now); d.setHours(0, 0, 0, 0); return d.getTime() }
const startOfMonth = (now: number) => { const d = new Date(startOfDay(now)); d.setDate(1); return d.getTime() }

type Stat = { start: number | string; change?: number | null }
const startOf = (s: Stat) => (typeof s.start === 'number' ? s.start : Date.parse(s.start))

/** Usage of the meters, summed; undefined until loaded */
export function usageOf(ids: string[]): Usage | undefined {
  const parts = ids.map(id => cache.get(id)?.usage)
  if (!parts.length || parts.some(p => !p)) return undefined
  const hours = new Map<number, number>()
  for (const p of parts) for (const [t, v] of p!.hours) hours.set(t, (hours.get(t) ?? 0) + v)
  return {
    today: parts.reduce((s, p) => s + p!.today, 0),
    month: parts.reduce((s, p) => s + p!.month, 0),
    hours: [...hours.entries()].sort((a, b) => a[0] - b[0]),
  }
}

export const usageFresh = (ids: string[], now = Date.now()) => ids.every(id => { const c = cache.get(id); return !!c && now - c.at < STALE_MS })

/** Hourly changes of the last day and the month's change, in two calls for all meters asked together */
export function loadUsage(hass: HomeAssistant, ids: string[], now = Date.now()): Promise<void> {
  const key = ids.join(',')
  if (!hass.callWS || !ids.length || usageFresh(ids, now)) return Promise.resolve()
  const running = loading.get(key)
  if (running) return running
  const job = (async () => {
    const day = startOfDay(now)
    const ask = (start: number, period: 'hour' | 'month') => hass.callWS!<Record<string, Stat[]>>({
      type: 'recorder/statistics_during_period', start_time: new Date(start).toISOString(), statistic_ids: ids, period, types: ['change'],
    }).catch(() => ({} as Record<string, Stat[]>))
    // A day back, or to midnight if that is further (never: a day is 24 hours, but DST makes it 23 or 25)
    const [hourly, monthly] = await Promise.all([ask(Math.min(day, now - 24 * 3600_000), 'hour'), ask(startOfMonth(now), 'month')])
    for (const id of ids) {
      const hours = (hourly?.[id] ?? []).map(s => [startOf(s), Number(s.change) || 0] as [number, number]).filter(([t]) => Number.isFinite(t))
      const month = (monthly?.[id] ?? []).reduce((sum, s) => sum + (Number(s.change) || 0), 0)
      cache.set(id, {
        at: now,
        usage: { today: hours.filter(([t]) => t >= day).reduce((s, [, v]) => s + v, 0), month, hours: hours.filter(([t]) => t >= now - 24 * 3600_000) },
      })
    }
  })().finally(() => loading.delete(key))
  loading.set(key, job)
  return job
}

// ── Per day, for the week and month views ─────────────────

/** What the bars cover: the last day by the hour, or the last 7 or 30 days by the day */
export type Range = 'day' | 'week' | 'month'
export const RANGE_DAYS = { week: 7, month: 30 } as const

const days = new Map<string, { at: number; days: [start: number, change: number][] }>()
const daysLoading = new Map<string, Promise<void>>()
const dayKey = (range: Exclude<Range, 'day'>, id: string) => `${range}:${id}`

/** Midnight a number of days back, by the calendar (DST makes a day 23 or 25 hours) */
const daysBack = (now: number, n: number) => { const d = new Date(startOfDay(now)); d.setDate(d.getDate() - n); return d.getTime() }

/** Use per day over the range, today last, summed over the meters; undefined until loaded */
export function daysOf(ids: string[], range: Exclude<Range, 'day'>): [number, number][] | undefined {
  const parts = ids.map(id => days.get(dayKey(range, id))?.days)
  if (!parts.length || parts.some(p => !p)) return undefined
  const sum = new Map<number, number>()
  for (const p of parts) for (const [t, v] of p!) sum.set(t, (sum.get(t) ?? 0) + v)
  return [...sum.entries()].sort((a, b) => a[0] - b[0])
}

export const daysFresh = (ids: string[], range: Exclude<Range, 'day'>, now = Date.now()) =>
  ids.every(id => { const c = days.get(dayKey(range, id)); return !!c && now - c.at < STALE_MS })

/** Daily changes of the last 7 or 30 days, in one call for all meters asked together. Days without a change count 0. */
export function loadDays(hass: HomeAssistant, ids: string[], range: Exclude<Range, 'day'>, now = Date.now()): Promise<void> {
  const key = `${range}:${ids.join(',')}`
  if (!hass.callWS || !ids.length || daysFresh(ids, range, now)) return Promise.resolve()
  const running = daysLoading.get(key)
  if (running) return running
  const n = RANGE_DAYS[range]
  const starts = Array.from({ length: n }, (_, i) => daysBack(now, n - 1 - i))
  const job = hass.callWS<Record<string, Stat[]>>({
    type: 'recorder/statistics_during_period', start_time: new Date(starts[0]!).toISOString(), statistic_ids: ids, period: 'day', types: ['change'],
  }).catch(() => ({} as Record<string, Stat[]>)).then(result => {
    for (const id of ids) {
      const byDay = new Map((result?.[id] ?? []).map(s => [startOfDay(startOf(s)), Number(s.change) || 0]))
      days.set(dayKey(range, id), { at: now, days: starts.map(t => [t, byDay.get(t) ?? 0]) })
    }
  }).finally(() => daysLoading.delete(key))
  daysLoading.set(key, job)
  return job
}

// ── What is usual ─────────────────────────────────────────

/** Days the usual figure looks back on */
export const USUAL_DAYS = 14
/** Fewer days with data than this, and there is no usual yet (a meter added last week) */
const USUAL_MIN_DAYS = 4
const USUAL_STALE_MS = 60 * 60_000

type StatKind = 'change' | 'mean'
const past = new Map<string, { at: number; day: number; hours: [start: number, value: number][] }>()
const pastLoading = new Map<string, Promise<void>>()
const pastKey = (kind: StatKind, id: string) => `${kind}:${id}`

export const pastFresh = (ids: string[], kind: StatKind, now = Date.now()) => ids.every(id => {
  const c = past.get(pastKey(kind, id))
  return !!c && now - c.at < USUAL_STALE_MS && c.day === startOfDay(now)
})

/**
 * The hours of the last 14 days before today, in one call for all sensors asked together: the change of a meter,
 * the mean of a power sensor (in watts, whatever the sensor's unit). Kept for an hour.
 */
export function loadPast(hass: HomeAssistant, ids: string[], kind: StatKind, now = Date.now()): Promise<void> {
  const key = `${kind}:${ids.join(',')}`
  if (!hass.callWS || !ids.length || pastFresh(ids, kind, now)) return Promise.resolve()
  const running = pastLoading.get(key)
  if (running) return running
  const day = startOfDay(now)
  const job = hass.callWS<Record<string, (Stat & { mean?: number | null })[]>>({
    type: 'recorder/statistics_during_period', start_time: new Date(daysBack(now, USUAL_DAYS)).toISOString(), end_time: new Date(day).toISOString(),
    statistic_ids: ids, period: 'hour', types: [kind], ...(kind === 'mean' ? { units: { power: 'W' } } : {}),
  }).catch(() => ({} as Record<string, Stat[]>)).then(result => {
    for (const id of ids) {
      const hours = ((result?.[id] ?? []) as (Stat & { mean?: number | null })[])
        .map(s => [startOf(s), Number(kind === 'mean' ? s.mean : s.change)] as [number, number])
        .filter(([t, v]) => Number.isFinite(t) && Number.isFinite(v))
      past.set(pastKey(kind, id), { at: now, day, hours })
    }
  }).finally(() => pastLoading.delete(key))
  pastLoading.set(key, job)
  return job
}

const median = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2
}

/** Each of the past days, its midnight and the hours of every sensor in it summed by hour start */
function pastDays(ids: string[], kind: StatKind, now: number) {
  const parts = ids.map(id => past.get(pastKey(kind, id))?.hours)
  if (!parts.length || parts.some(p => !p)) return undefined
  const byHour = new Map<number, number>()
  for (const p of parts) for (const [t, v] of p!) byHour.set(t, (byHour.get(t) ?? 0) + v)
  return Array.from({ length: USUAL_DAYS }, (_, i) => daysBack(now, USUAL_DAYS - i)).map(midnight => {
    const next = new Date(midnight); next.setDate(next.getDate() + 1)
    return { midnight, hours: [...byHour].filter(([t]) => t >= midnight && t < next.getTime()) }
  })
}

/**
 * What the meters usually used by this time of day: the median of the last 14 days up to the hour today's figure
 * reaches (today counts whole hours from the statistics), and of their whole days. Undefined until loaded, or with
 * too few days of data. A median, so a day away or with guests doesn't move it.
 */
export function usualSoFar(ids: string[], now = Date.now()): { soFar: number; day: number } | undefined {
  const days = pastDays(ids, 'change', now)?.filter(d => d.hours.length)
  if (!days || days.length < USUAL_MIN_DAYS) return undefined
  const hour = new Date(now).getHours()
  const until = (midnight: number) => { const d = new Date(midnight); d.setHours(hour); return d.getTime() }
  return {
    soFar: median(days.map(d => d.hours.filter(([t]) => t < until(d.midnight)).reduce((s, [, v]) => s + v, 0))),
    day: median(days.map(d => d.hours.reduce((s, [, v]) => s + v, 0))),
  }
}

/** The house's usual power at this hour: the median over the last 14 days of the sensors' summed mean in this hour */
export function usualPower(ids: string[], now = Date.now()): number | undefined {
  const hour = new Date(now).getHours()
  const at = (midnight: number) => { const d = new Date(midnight); d.setHours(hour); return d.getTime() }
  const values = (pastDays(ids, 'mean', now) ?? []).flatMap(d => {
    const slot = d.hours.find(([t]) => t === at(d.midnight))
    return slot ? [slot[1]] : []
  })
  return values.length >= USUAL_MIN_DAYS ? median(values) : undefined
}

/** How a figure compares: well below, about, above or well above what is usual, or near or past a limit */
export type Level = 'less' | 'usual' | 'more' | 'much'

/**
 * A limit wins: from 80 % of it the figure is "more", from the limit on "much". Else the usual figure: a quarter
 * above is "more", twice "much", a quarter below "less". A difference smaller than `floor` is no difference, so a
 * flush at three in the morning, when nothing usually runs, stays "usual".
 */
export function levelOf(value: number, usual: number | undefined, floor: number, limit?: number): Level | undefined {
  if (limit !== undefined && limit > 0) return value >= limit ? 'much' : value >= 0.8 * limit ? 'more' : 'usual'
  if (usual === undefined) return undefined
  const diff = value - usual
  if (Math.abs(diff) < floor) return 'usual'
  if (value >= 2 * usual) return 'much'
  if (value >= 1.25 * usual) return 'more'
  if (value <= 0.75 * usual) return 'less'
  return 'usual'
}

// ── One counter's use today ───────────────────────────────

const today = new Map<string, { at: number; day: number; value?: number }>()
const todayLoading = new Map<string, Promise<void>>()

/** What a counter went up by since midnight; undefined until loaded or without statistics */
export const todayOf = (id: string) => today.get(id)?.value

/**
 * The change since midnight, as HA's statistic card reckons it: the hours from the long-term statistics, the
 * current hour from the five-minute ones, so a program that runs right now counts too. Kept for ten minutes.
 */
export const todayFresh = (id: string, now = Date.now()) => {
  const known = today.get(id)
  return !!known && now - known.at < STALE_MS && known.day === startOfDay(now)
}

export function loadToday(hass: HomeAssistant, id: string, now = Date.now()): Promise<void> {
  if (!hass.callWS || todayFresh(id, now)) return Promise.resolve()
  const running = todayLoading.get(id)
  if (running) return running
  const job = hass.callWS<{ change?: number | null }>({
    type: 'recorder/statistic_during_period', statistic_id: id, calendar: { period: 'day' }, types: ['change'],
  }).then(r => {
    const value = Number(r?.change)
    today.set(id, { at: now, day: startOfDay(now), ...(r?.change != null && Number.isFinite(value) ? { value } : {}) })
  }).catch(() => { today.set(id, { at: now, day: startOfDay(now) }) })
    .finally(() => todayLoading.delete(id))
  todayLoading.set(id, job)
  return job
}

/** For tests */
export function clearUsage() {
  cache.clear()
  loading.clear()
  days.clear()
  daysLoading.clear()
  today.clear()
  todayLoading.clear()
  past.clear()
  pastLoading.clear()
}

/** The meter's unit */
export function meterUnit(hass: HomeAssistant, meter: Meter): string {
  return String(hass.states[meter.meters[0]!]?.attributes.unit_of_measurement ?? 'm³')
}

export function formatVolume(value: number, unit: string, kind: MeterKind, lang: string): { value: string; unit: string } {
  // Water below a cubic metre reads better in litres
  if (kind === 'water' && unit === 'm³' && Math.abs(value) < 1) {
    return { value: new Intl.NumberFormat(lang, { maximumFractionDigits: 0 }).format(value * 1000), unit: 'L' }
  }
  const digits = Math.abs(value) < 10 ? 2 : Math.abs(value) < 100 ? 1 : 0
  return { value: new Intl.NumberFormat(lang, { maximumFractionDigits: digits }).format(value), unit }
}

/** The current flow, summed over the flow sensors; undefined without one */
export function meterFlow(hass: HomeAssistant, meter: Meter): { value: number; unit: string } | undefined {
  const readings = (meter.rates ?? []).map(id => hass.states[id]).filter(e => e && Number.isFinite(Number(e.state)))
  if (!readings.length) return undefined
  return { value: readings.reduce((s, e) => s + Number(e!.state), 0), unit: String(readings[0]!.attributes.unit_of_measurement ?? '') }
}

/** Price per unit: the price entity's state, or the fixed number */
export function meterPrice(hass: HomeAssistant, meter: Meter): number | undefined {
  if (meter.price_entity) {
    const n = Number(hass.states[meter.price_entity]?.state)
    if (Number.isFinite(n)) return n
  }
  return meter.price
}
