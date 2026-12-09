// Timers set by voice ("ten minutes for the pasta"): since Home Assistant 2026.12 a voice satellite keeps them in a
// timer list (`timer_list.*`). The entity's state is only how many run; the timers themselves come from the list's
// `get_timers` action, asked over the websocket with its response, as for to-do items. Each timer is handed to the
// status chips as an entity of its own, so it counts down there like a timer helper.
import { domainOf } from './presentation'
import type { HassEntity, HomeAssistant } from './types'

export type ListTimerStatus = 'active' | 'paused' | 'finished' | 'cancelled'

export interface ListTimer {
  timer_id: string
  name?: string | null
  status: ListTimerStatus
  /** Seconds it was started with */
  created_duration?: number
  /** While running */
  finishes_at?: string | null
  /** While paused, in seconds */
  paused_remaining?: number | null
  /** Once finished or cancelled */
  ended_at?: string | null
  /** Seconds left when the list was sent */
  remaining?: number
}

/** A finished timer stays this long, as on Home Assistant's own card */
export const FINISHED_SHOWN = 5 * 60_000
/** Time added by voice changes nothing HA would announce: while timers run, the list is asked again this often */
const REFRESH = 15_000
/** A timer reaching zero changes the list a moment later */
const SETTLE = 800

interface Cached {
  /** The entity's state and last change when the list was fetched */
  key: string
  fetched: number
  timers: ListTimer[]
  pending?: Promise<void>
}
const cache = new Map<string, Cached>()

const keyOf = (e: HassEntity) => `${e.state}|${e.last_updated ?? e.last_changed}`

export async function fetchTimers(hass: HomeAssistant, list: string): Promise<ListTimer[]> {
  if (!hass.callWS) return []
  const result = await hass.callWS<{ response?: Record<string, { timers?: ListTimer[] }> }>({
    type: 'call_service', domain: 'timer_list', service: 'get_timers', service_data: {}, target: { entity_id: list }, return_response: true,
  })
  const timers = result?.response?.[list]?.timers
  return Array.isArray(timers) ? timers.filter(t => t && typeof t.timer_id === 'string') : []
}

const time = (iso?: string | null) => {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isFinite(t) ? t : undefined
}

/** Milliseconds left: from the finish time while it runs, what was left while paused, nothing once over */
export function listTimerLeft(timer: Pick<ListTimer, 'status' | 'finishes_at' | 'paused_remaining' | 'remaining'>, now: number) {
  if (timer.status === 'paused') return Math.max(0, (timer.paused_remaining ?? timer.remaining ?? 0) * 1000)
  if (timer.status !== 'active') return 0
  const end = time(timer.finishes_at)
  return Math.max(0, end !== undefined ? end - now : (timer.remaining ?? 0) * 1000)
}

/** The timers worth a chip: running and paused ones, and a finished one for a few minutes */
export function shownTimers(timers: ListTimer[], now: number) {
  return timers.filter(t => t.status === 'active' || t.status === 'paused' ||
    (t.status === 'finished' && now - (time(t.ended_at) ?? now) < FINISHED_SHOWN))
}

/** The list's timers as entities for the chips: the list's id (its room, its dialog), the timer in the attributes */
export function timerEntities(list: HassEntity, timers: ListTimer[], now: number): HassEntity[] {
  return shownTimers(timers, now).map(t => ({
    entity_id: list.entity_id,
    state: t.status,
    last_changed: list.last_changed,
    attributes: {
      ...(t.name ? { friendly_name: t.name } : {}),
      timer_id: t.timer_id, list_timer: true,
      created_duration: t.created_duration, finishes_at: t.finishes_at, paused_remaining: t.paused_remaining, remaining: t.remaining, ended_at: t.ended_at,
    },
  }))
}

/** A timer of a list, as `timerEntities` makes it */
export const isListTimer = (e: HassEntity) => domainOf(e.entity_id) === 'timer_list' && e.attributes.list_timer === true

/** Ask the list again, at the next look */
export const refreshTimers = (list: string) => {
  const cached = cache.get(list)
  if (cached) cached.key = ''
}

/**
 * The timers of the given lists as far as known, fetching a list again when its count changed, while timers run
 * (every 15 s, for time added by voice) and when one reaches zero. `changed` is called when a fetch brings news.
 */
export function voiceTimers(hass: HomeAssistant, lists: HassEntity[], now: number, changed: () => void): HassEntity[] {
  const out: HassEntity[] = []
  for (const list of lists) {
    if (list.state === 'unavailable' || list.state === 'unknown') continue
    const cached = cache.get(list.entity_id)
    const running = cached?.timers.filter(t => t.status === 'active') ?? []
    const due = running.some(t => (time(t.finishes_at) ?? Infinity) + SETTLE < now)
    const stale = !cached || cached.key !== keyOf(list) || due || (running.length > 0 && now - cached.fetched > REFRESH)
    if (stale && !cached?.pending) {
      const entry: Cached = cached ?? { key: '', fetched: 0, timers: [] }
      entry.key = keyOf(list)
      entry.fetched = now
      entry.pending = fetchTimers(hass, list.entity_id)
        .then(timers => {
          const news = JSON.stringify(timers) !== JSON.stringify(entry.timers)
          entry.timers = timers
          if (news) changed()
        })
        .catch(() => { /* an older HA or a list that went away: no timers */ })
        .finally(() => { entry.pending = undefined })
      cache.set(list.entity_id, entry)
    }
    if (cached) out.push(...timerEntities(list, cached.timers, now))
  }
  return out
}

/**
 * The entities for the status chips with the voice timers in: every timer of a satellite's list on its own, and that
 * satellite's "next timer" sensor left out, which would count the first of them twice.
 */
export function withVoiceTimers(hass: HomeAssistant, entities: HassEntity[], now: number, changed: () => void): HassEntity[] {
  const lists = entities.filter(e => domainOf(e.entity_id) === 'timer_list')
  if (!lists.length) return entities
  const devices = new Set(lists.map(e => hass.entities[e.entity_id]?.device_id).filter(Boolean))
  const nextTimer = (e: HassEntity) => domainOf(e.entity_id) === 'sensor' && e.attributes.device_class === 'timestamp' &&
    /timer/i.test(e.entity_id) && devices.has(hass.entities[e.entity_id]?.device_id)
  return [...entities.filter(e => !nextTimer(e)), ...voiceTimers(hass, lists, now, changed)]
}
