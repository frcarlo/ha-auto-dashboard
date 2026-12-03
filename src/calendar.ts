// Calendar arithmetic without a card: the days a month or week shows, events from HA's calendar API
// in local time, which events fall on a day, and how overlapping events share a day's column.

import type { HomeAssistant } from './types'

/** people: one day with a column per person instead of per day */
export type CalendarView = 'month' | 'week' | 'day' | 'people'

/** A start or end: the REST API sends {date} or {dateTime}, a subscription a plain date or date-time */
export type ApiDate = { date?: string; dateTime?: string } | string

/** An event as HA's REST API or a calendar subscription returns it: all-day events have dates, timed ones date-times */
export interface ApiEvent {
  summary?: string
  start: ApiDate
  end: ApiDate
  description?: string | null
  location?: string | null
  uid?: string | null
  recurrence_id?: string | null
  rrule?: string | null
}

export interface CalEvent {
  id: string
  calendar: string
  title: string
  start: Date
  /** Exclusive, like HA: an all-day event on the 5th ends on the 6th at midnight */
  end: Date
  allDay: boolean
  location?: string
  description?: string
  /** What HA needs to change or delete the event */
  uid?: string
  recurrenceId?: string
  /** Part of a series: changing or deleting asks for this one or this and the following */
  recurring: boolean
}

const DAY_MS = 86_400_000

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
export const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
/** Local yyyy-mm-dd */
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const timed = (value: ApiDate) => typeof value === 'string' ? value.includes('T') : !!value.dateTime

/** A date-only value is a local day, not UTC midnight */
function parse(value: ApiDate | undefined): Date | undefined {
  if (!value) return undefined
  const text = typeof value === 'string' ? value : value.dateTime ?? value.date
  if (!text) return undefined
  if (timed(value)) return new Date(text)
  const [y, m, d] = text.split('-').map(Number)
  return new Date(y!, m! - 1, d!)
}

export function toEvent(calendar: string, e: ApiEvent, i: number): CalEvent | undefined {
  const start = parse(e.start)
  const end = parse(e.end) ?? start
  if (!start || !end) return undefined
  const allDay = !timed(e.start)
  return {
    id: `${calendar}|${e.uid ?? i}|${e.recurrence_id ?? start.toISOString()}`,
    calendar, title: e.summary?.trim() || '–', start,
    // A zero-length all-day event still covers its day
    end: allDay && end <= start ? addDays(start, 1) : end,
    allDay,
    ...(e.location ? { location: e.location } : {}),
    ...(e.description ? { description: e.description } : {}),
    ...(e.uid ? { uid: e.uid } : {}),
    ...(e.recurrence_id ? { recurrenceId: e.recurrence_id } : {}),
    recurring: !!(e.rrule || e.recurrence_id),
  }
}

/** First day of the week the date is in; 1 = Monday, 0 = Sunday */
export function weekStart(d: Date, firstDay = 1) {
  const diff = (d.getDay() - firstDay + 7) % 7
  return addDays(startOfDay(d), -diff)
}

/** The days a view shows: six whole weeks for a month, seven days for a week, one for a day. */
export function viewDays(view: CalendarView, anchor: Date, firstDay = 1): Date[] {
  if (view === 'day' || view === 'people') return [startOfDay(anchor)]
  if (view === 'week') return Array.from({ length: 7 }, (_, i) => addDays(weekStart(anchor, firstDay), i))
  const first = weekStart(new Date(anchor.getFullYear(), anchor.getMonth(), 1), firstDay)
  // Five weeks when the month fits, so no row is all next month
  const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0)
  const weeks = Math.ceil((Math.round((startOfDay(last).getTime() - first.getTime()) / DAY_MS) + 1) / 7)
  return Array.from({ length: weeks * 7 }, (_, i) => addDays(first, i))
}

/** The date the arrows lead to: a month, a week or a day away. */
export function step(view: CalendarView, anchor: Date, by: number): Date {
  if (view === 'month') return new Date(anchor.getFullYear(), anchor.getMonth() + by, 1)
  return addDays(anchor, by * (view === 'week' ? 7 : 1))
}

/** Events touching a day, all-day ones first, then by start. */
export function eventsOn(events: CalEvent[], day: Date): CalEvent[] {
  const from = startOfDay(day).getTime()
  const to = addDays(day, 1).getTime()
  return events
    .filter(e => e.start.getTime() < to && e.end.getTime() > from)
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.getTime() - b.start.getTime() || a.title.localeCompare(b.title))
}

export interface Placed {
  event: CalEvent
  /** Minutes from the day's midnight, clipped to the day */
  top: number
  height: number
  column: number
  columns: number
}

/** Timed events of one day in columns, so overlapping ones stand side by side. */
export function layoutDay(events: CalEvent[], day: Date): Placed[] {
  const from = startOfDay(day).getTime()
  const timed = eventsOn(events, day).filter(e => !e.allDay)
  const placed: Placed[] = []
  let cluster: Placed[] = []
  let clusterEnd = -Infinity
  const close = () => {
    const columns = Math.max(1, ...cluster.map(p => p.column + 1))
    for (const p of cluster) p.columns = columns
    cluster = []
  }
  for (const event of timed) {
    const top = Math.max(0, (event.start.getTime() - from) / 60_000)
    const bottom = Math.min(24 * 60, (event.end.getTime() - from) / 60_000)
    // At least a quarter hour high, so a short event stays readable
    const p: Placed = { event, top, height: Math.max(15, bottom - top), column: 0, columns: 1 }
    if (top >= clusterEnd) { close(); clusterEnd = -Infinity }
    const taken = new Set(cluster.filter(c => c.top + c.height > top).map(c => c.column))
    while (taken.has(p.column)) p.column++
    cluster.push(p)
    placed.push(p)
    clusterEnd = Math.max(clusterEnd, top + p.height)
  }
  close()
  return placed
}

/** Calendar colors: distinct hues that read on dark and light, as r, g, b */
export const CALENDAR_COLORS = ['59, 130, 246', '34, 197, 94', '245, 158, 11', '236, 72, 153', '20, 184, 166', '168, 85, 247', '239, 68, 68', '132, 204, 22']

/** calendar entity supported_features bits */
export const CAL_CREATE = 1
export const CAL_DELETE = 2
export const CAL_UPDATE = 4

/** An event as the form holds it: dates and times as the inputs give them, the end day inclusive */
export interface EventDraft {
  calendar: string
  title: string
  allDay: boolean
  startDate: string
  startTime: string
  endDate: string
  endTime: string
  location: string
  description: string
}

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
const localDate = (date: string) => { const [y, m, d] = date.split('-').map(Number); return new Date(y!, m! - 1, d!) }
const localTime = (date: string, time: string) => { const d = localDate(date); const [h, m] = time.split(':').map(Number); d.setHours(h ?? 0, m ?? 0); return d }

/** A new event of an hour from the given start */
export function newDraft(calendar: string, start: Date, allDay = false): EventDraft {
  const end = new Date(start.getTime() + 3_600_000)
  return { calendar, title: '', allDay, startDate: dayKey(start), startTime: hhmm(start), endDate: dayKey(allDay ? start : end), endTime: hhmm(end), location: '', description: '' }
}

export function draftOf(e: CalEvent): EventDraft {
  const last = e.allDay ? addDays(e.end, -1) : e.end
  return {
    calendar: e.calendar, title: e.title === '–' ? '' : e.title, allDay: e.allDay,
    startDate: dayKey(e.start), startTime: hhmm(e.start), endDate: dayKey(last), endTime: hhmm(e.end),
    location: e.location ?? '', description: e.description ?? '',
  }
}

/** A new start moves the end along, so the event keeps its length */
export function moveStart(d: EventDraft, startDate: string, startTime: string): EventDraft {
  if (d.allDay) {
    const days = Math.round((localDate(d.endDate).getTime() - localDate(d.startDate).getTime()) / DAY_MS)
    return { ...d, startDate, endDate: dayKey(addDays(localDate(startDate), Math.max(0, days))) }
  }
  const length = Math.max(0, localTime(d.endDate, d.endTime).getTime() - localTime(d.startDate, d.startTime).getTime())
  const end = new Date(localTime(startDate, startTime).getTime() + length)
  return { ...d, startDate, startTime, endDate: dayKey(end), endTime: hhmm(end) }
}

/** Local date-time with its offset, so HA reads it in the time the person meant */
export function localIso(d: Date) {
  const off = -d.getTimezoneOffset()
  const sign = off >= 0 ? '+' : '-'
  const abs = Math.abs(off)
  return `${dayKey(d)}T${hhmm(d)}:00${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`
}

/** The event for HA's calendar/event/create and update, or why it cannot be saved */
export function draftPayload(d: EventDraft): { event: Record<string, string> } | { error: 'title' | 'end' } {
  const summary = d.title.trim()
  if (!summary) return { error: 'title' }
  const extra = { ...(d.location.trim() ? { location: d.location.trim() } : {}), ...(d.description.trim() ? { description: d.description.trim() } : {}) }
  if (d.allDay) {
    if (d.endDate < d.startDate) return { error: 'end' }
    // HA's end of an all-day event is the day after
    return { event: { summary, dtstart: d.startDate, dtend: dayKey(addDays(localDate(d.endDate), 1)), ...extra } }
  }
  const start = localTime(d.startDate, d.startTime)
  const end = localTime(d.endDate, d.endTime)
  if (end <= start) return { error: 'end' }
  return { event: { summary, dtstart: localIso(start), dtend: localIso(end), ...extra } }
}

/** A person's column in the people view: their calendars, and the school timetables among them */
export interface PersonCalendars {
  person: string
  calendars: string[]
  /** Timetables whose lessons show as one block for the school day */
  school?: string[]
}

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss')
const words = (s: string) => fold(s).split(/[^a-z0-9]+/).filter(w => w.length >= 3)

/** A person's first names: of the name shown ("Anna Miller") and of the entity id (person.annie) */
export function firstNames(hass: HomeAssistant, person: string) {
  const name = String(hass.states[person]?.attributes.friendly_name ?? '')
  return new Set([words(name)[0], words(person.split('.')[1] ?? '')[0]].filter((w): w is string => !!w))
}

/**
 * Who has which calendar. A calendar named with a person's first name is theirs ("Anna", "Ben Alexander Miller
 * Stundenplan"), a school timetable goes to the pupil it was found for. The last name never counts, it is the
 * whole family's. `manual` (calendar_people) wins for the people it lists: exactly those calendars, none for an empty list.
 * People without a calendar get no column.
 */
export function peopleCalendars(
  hass: HomeAssistant, persons: string[], calendars: string[],
  timetables: { name: string; timetable?: string }[] = [], manual: Record<string, string[]> = {},
): PersonCalendars[] {
  const named = (id: string) => new Set([...words(String(hass.states[id]?.attributes.friendly_name ?? '')), ...words(id.split('.')[1] ?? '')])
  const school = new Set(timetables.map(s => s.timetable).filter((id): id is string => !!id))
  return persons.map(person => {
    const own = manual[person]
    const first = firstNames(hass, person)
    const list = own ?? [
      ...calendars.filter(id => [...named(id)].some(w => first.has(w))),
      ...timetables.filter(s => s.timetable && words(s.name).some(w => first.has(w))).map(s => s.timetable!),
    ]
    const unique = [...new Set(list)].filter(id => hass.states[id])
    const lessons = unique.filter(id => school.has(id))
    return { person, calendars: unique, ...(lessons.length ? { school: lessons } : {}) }
  }).filter(p => p.calendars.length)
}

/** A cancelled lesson as school timetable integrations mark it */
const CANCELLED = /^\s*(❌|\(?entf(ä|ae)llt|cancel)/i

/**
 * A school day as one block: the lessons of a timetable that follow each other (breaks up to `gap` minutes) become
 * one event from the first to the last lesson, titled `title`, with the lessons in its description. Cancelled
 * lessons stay in the list but don't stretch the day.
 */
export function mergeLessons(events: CalEvent[], timetables: string[], title: string, time: (d: Date) => string, gap = 30): CalEvent[] {
  const school = new Set(timetables)
  const rest = events.filter(e => !school.has(e.calendar) || e.allDay)
  const lessons = events.filter(e => school.has(e.calendar) && !e.allDay).sort((a, b) => a.start.getTime() - b.start.getTime())
  const blocks: { calendar: string; held: CalEvent[]; all: CalEvent[] }[] = []
  for (const lesson of lessons) {
    const held = !CANCELLED.test(lesson.title)
    const last = [...blocks].reverse().find(b => b.calendar === lesson.calendar)
    const end = last?.all[last.all.length - 1]!.end
    if (last && end && sameDay(end, lesson.start) && lesson.start.getTime() - end.getTime() <= gap * 60_000) {
      last.all.push(lesson)
      if (held) last.held.push(lesson)
    } else blocks.push({ calendar: lesson.calendar, all: [lesson], held: held ? [lesson] : [] })
  }
  const merged = blocks.filter(b => b.held.length).map((b): CalEvent => ({
    id: `${b.held[0]!.id}+school`,
    calendar: b.calendar,
    title,
    start: b.held[0]!.start,
    end: b.held[b.held.length - 1]!.end,
    allDay: false,
    recurring: false,
    description: b.all.map(l => `${time(l.start)} ${l.title}`).join('\n'),
  }))
  return [...rest, ...merged]
}

/**
 * The one person an event of a shared calendar is about, by a first name in its title ("Zahnarzt Leni"). None when
 * it names nobody or several people ("Leni und Tom"), so it stays where everyone sees it.
 */
export function aboutWhom(title: string, people: { person: string; names: Set<string> }[]): string | undefined {
  const said = new Set(words(title))
  const named = people.filter(p => [...p.names].some(n => said.has(n)))
  return named.length === 1 ? named[0]!.person : undefined
}

/** What the day check finds: someone booked twice, a child done when every adult is busy, everyone out at once */
export type DayHint =
  | { kind: 'double'; person: string; a: CalEvent; b: CalEvent }
  | { kind: 'pickup'; person: string; at: Date; after: CalEvent }
  | { kind: 'away'; from: Date; to: Date }

export interface CheckColumn {
  person: string
  /** Has a school timetable: the one who may need picking up */
  pupil: boolean
  events: CalEvent[]
}

const MIN = 60_000

/** Timed events of a day, clipped to it, earliest first */
function busy(events: CalEvent[], day: Date) {
  const from = startOfDay(day).getTime()
  const to = addDays(startOfDay(day), 1).getTime()
  return events.filter(e => !e.allDay && e.start.getTime() < to && e.end.getTime() > from)
    .map(e => ({ e, s: Math.max(from, e.start.getTime()), t: Math.min(to, e.end.getTime()) }))
    .sort((a, b) => a.s - b.s)
}

/** Overlapping spans joined into one */
function union(spans: { s: number; t: number }[]) {
  const out: { s: number; t: number }[] = []
  for (const x of [...spans].sort((a, b) => a.s - b.s)) {
    const last = out[out.length - 1]
    if (last && x.s <= last.t) last.t = Math.max(last.t, x.t)
    else out.push({ s: x.s, t: x.t })
  }
  return out
}

/**
 * Warnings for one day of the people view, from the events alone:
 * - double: a person has two events at the same time (the same event in two calendars doesn't count),
 * - pickup: a pupil's event ends and isn't followed by another within 15 minutes, while every adult has an event,
 * - away: two or more people, and for at least 15 minutes all of them have an event.
 * With `now`, what is over by then is left out.
 */
export function dayCheck(columns: CheckColumn[], day: Date, now?: Date): DayHint[] {
  const hints: DayHint[] = []
  const past = (t: number) => !!now && t <= now.getTime()
  for (const c of columns) {
    const list = busy(c.events, day)
    list.forEach((x, i) => list.slice(i + 1).forEach(y => {
      const same = x.e.title === y.e.title && x.s === y.s
      if (y.s < x.t && !same && !past(Math.min(x.t, y.t))) hints.push({ kind: 'double', person: c.person, a: x.e, b: y.e })
    }))
  }
  const adults = columns.filter(c => !c.pupil).map(c => busy(c.events, day))
  if (adults.length) for (const c of columns.filter(c => c.pupil)) {
    const list = busy(c.events, day)
    for (const x of list) {
      const at = x.e.end.getTime()
      if (at !== x.t || past(at)) continue
      if (list.some(y => y !== x && y.s <= at + 15 * MIN && y.t > at)) continue
      if (adults.every(a => a.some(y => y.s <= at && y.t > at))) hints.push({ kind: 'pickup', person: c.person, at: x.e.end, after: x.e })
    }
  }
  if (columns.length >= 2) {
    let common = union(busy(columns[0]!.events, day))
    for (const c of columns.slice(1)) {
      const theirs = union(busy(c.events, day))
      common = common.flatMap(a => theirs.map(b => ({ s: Math.max(a.s, b.s), t: Math.min(a.t, b.t) }))).filter(x => x.t > x.s)
    }
    for (const x of common) if (x.t - x.s >= 15 * MIN && !past(x.t)) hints.push({ kind: 'away', from: new Date(x.s), to: new Date(x.t) })
  }
  return hints
}
