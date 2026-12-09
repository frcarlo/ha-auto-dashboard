// How warm each room was through the last day, for the curves beneath the house on the climate page. From HA's
// long-term statistics of the rooms' temperature sensors, in five-minute means: light to ask for, kept ten days,
// and already smoothed. Asked again every five minutes while the card is on screen.
import type { HomeAssistant } from './types'

export const TREND_HOURS = 24
/** A new five-minute mean comes this often */
export const TREND_REFRESH = 5 * 60_000

export type Series = [number, number][]

type Stat = { start: number | string; mean?: number | null }

export async function fetchTrend(hass: HomeAssistant, sensors: string[], now: number): Promise<Record<string, Series>> {
  if (!hass.callWS || !sensors.length) return {}
  const result = await hass.callWS<Record<string, Stat[]>>({
    type: 'recorder/statistics_during_period', start_time: new Date(now - TREND_HOURS * 3_600_000).toISOString(),
    statistic_ids: sensors, period: '5minute', types: ['mean'],
  })
  const out: Record<string, Series> = {}
  for (const id of sensors) {
    const points = (result?.[id] ?? [])
      .map(s => [typeof s.start === 'number' ? s.start : Date.parse(s.start), Number(s.mean ?? NaN)] as [number, number])
      .filter(([t, v]) => Number.isFinite(t) && Number.isFinite(v))
      .sort((a, b) => a[0] - b[0])
    if (points.length >= 2) out[id] = points
  }
  return out
}

/** The value at a moment: the last mean that started before it, nothing before the series begins */
export function valueAt(series: Series | undefined, time: number): number | undefined {
  if (!series?.length || time < series[0]![0]) return undefined
  let lo = 0
  let hi = series.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (series[mid]![0] <= time) lo = mid
    else hi = mid - 1
  }
  return series[lo]![1]
}

/** The range the curves span, with the comfortable band in it and whole degrees at the ends */
export function trendRange(series: Series[], comfort: [number, number]): [number, number] {
  const values = series.flatMap(s => s.map(p => p[1]))
  const lo = Math.floor(Math.min(comfort[0], ...values) - 0.5)
  const hi = Math.ceil(Math.max(comfort[1], ...values) + 0.5)
  return [lo, Math.max(hi, lo + 4)]
}

/** A line through the points in a 1000 × 100 box between the two times and the two temperatures; gaps over 30 min break it */
export function trendPath(series: Series, from: number, to: number, [lo, hi]: [number, number]): string {
  const x = (t: number) => (((t - from) / (to - from)) * 1000).toFixed(1)
  const y = (v: number) => ((1 - (v - lo) / (hi - lo)) * 100).toFixed(2)
  let d = ''
  let last = -Infinity
  for (const [t, v] of series) {
    if (t < from) continue
    d += `${t - last > 30 * 60_000 ? 'M' : 'L'}${x(t)},${y(v)}`
    last = t
  }
  return d
}

/** The area under the line, down to the floor of the box, gaps bridged */
export function trendArea(series: Series, from: number, to: number, range: [number, number]): string {
  const line = trendPath(series, from, to, range).replace(/M/g, 'L').replace(/^L/, 'M')
  const xs = [...line.matchAll(/[ML]([\d.-]+),/g)].map(m => m[1])
  return xs.length < 2 ? '' : `${line}L${xs[xs.length - 1]},100L${xs[0]},100Z`
}
