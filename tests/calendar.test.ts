import { describe, expect, it } from 'vitest'
import { aboutWhom, dayCheck, firstNames, mergeLessons, peopleCalendars, dayKey, draftOf, draftPayload, eventsOn, layoutDay, localIso, moveStart, newDraft, step, toEvent, viewDays, weekStart } from '../src/calendar'
import type { CalEvent } from '../src/calendar'
import type { HomeAssistant } from '../src/types'

const at = (s: string) => new Date(s)

describe('calendar', () => {
  it('shows whole weeks for a month, Monday first, and only as many as the month needs', () => {
    // November 2026 starts on a Sunday: the first row begins on Monday, October 26
    const nov = viewDays('month', at('2026-11-06T12:00'))
    expect(dayKey(nov[0]!)).toBe('2026-10-26')
    expect(nov.length).toBe(42)
    // February 2027 starts on a Monday and fills exactly four weeks
    expect(viewDays('month', at('2027-02-10T12:00')).length).toBe(28)
    expect(dayKey(viewDays('week', at('2026-11-06T12:00'))[0]!)).toBe('2026-11-02')
    expect(dayKey(weekStart(at('2026-11-06T12:00'), 0))).toBe('2026-11-01')
    expect(viewDays('day', at('2026-11-06T18:00')).map(dayKey)).toEqual(['2026-11-06'])
  })

  it('steps a month, a week or a day', () => {
    expect(dayKey(step('month', at('2026-01-31T12:00'), 1))).toBe('2026-02-01')
    expect(dayKey(step('week', at('2026-11-06T12:00'), -1))).toBe('2026-10-30')
    expect(dayKey(step('day', at('2026-12-31T12:00'), 1))).toBe('2027-01-01')
  })

  it('reads events as a subscription pushes them, with plain date and date-time strings', () => {
    const day = toEvent('calendar.abfall', { summary: 'Restmüll', start: '2026-12-14', end: '2026-12-15' }, 0)!
    expect(day.allDay).toBe(true)
    expect(day.start).toEqual(new Date(2026, 11, 14))
    const timed = toEvent('calendar.abfall', { summary: 'Restmüll', start: '2026-12-14T07:00:00+01:00', end: '2026-12-14T07:30:00+01:00', uid: 'x' }, 0)!
    expect(timed.allDay).toBe(false)
    expect(timed.end.getTime() - timed.start.getTime()).toBe(30 * 60_000)
    expect(timed.uid).toBe('x')
  })

  it('reads all-day events as local days, with the end exclusive', () => {
    const e = toEvent('calendar.familie', { summary: 'Urlaub', start: { date: '2026-11-05' }, end: { date: '2026-11-07' } }, 0)!
    expect(e.allDay).toBe(true)
    expect(eventsOn([e], at('2026-11-06T00:00')).length).toBe(1)
    expect(eventsOn([e], at('2026-11-07T00:00')).length).toBe(0)
    // Some calendars send an all-day event with the same start and end
    expect(toEvent('c', { start: { date: '2026-11-05' }, end: { date: '2026-11-05' } }, 0)!.end.getDate()).toBe(6)
  })

  it('lists all-day events first, then by start', () => {
    const a = toEvent('c', { summary: 'Spät', start: { dateTime: '2026-11-06T18:00:00' }, end: { dateTime: '2026-11-06T19:00:00' } }, 0)!
    const b = toEvent('c', { summary: 'Früh', start: { dateTime: '2026-11-06T08:00:00' }, end: { dateTime: '2026-11-06T09:00:00' } }, 1)!
    const c = toEvent('c', { summary: 'Ganztags', start: { date: '2026-11-06' }, end: { date: '2026-11-07' } }, 2)!
    expect(eventsOn([a, b, c], at('2026-11-06T12:00')).map(e => e.title)).toEqual(['Ganztags', 'Früh', 'Spät'])
  })

  it('puts overlapping events side by side and lets the next one start fresh', () => {
    const ev = (title: string, from: string, to: string) => toEvent('c', { summary: title, start: { dateTime: `2026-11-06T${from}:00` }, end: { dateTime: `2026-11-06T${to}:00` } }, 0)!
    const placed = layoutDay([ev('A', '09:00', '10:30'), ev('B', '09:30', '10:00'), ev('C', '10:00', '11:00'), ev('D', '12:00', '12:05')], at('2026-11-06T00:00'))
    expect(placed.map(p => [p.event.title, p.column, p.columns, p.top, p.height])).toEqual([
      ['A', 0, 2, 540, 90], ['B', 1, 2, 570, 30], ['C', 1, 2, 600, 60],
      // Five minutes still get a quarter hour of height
      ['D', 0, 1, 720, 15],
    ])
  })

  it('keeps what HA needs to change an event, and knows a series', () => {
    const one = toEvent('c', { summary: 'A', uid: 'u1', start: { dateTime: '2026-11-06T08:00:00' }, end: { dateTime: '2026-11-06T09:00:00' } }, 0)!
    expect([one.uid, one.recurrenceId, one.recurring]).toEqual(['u1', undefined, false])
    const series = toEvent('c', { summary: 'B', uid: 'u2', recurrence_id: '20261106', rrule: 'FREQ=WEEKLY', start: { date: '2026-11-06' }, end: { date: '2026-11-07' } }, 0)!
    expect([series.recurrenceId, series.recurring]).toEqual(['20261106', true])
  })
})

describe('event form', () => {
  it('starts a new event with an hour, and an all-day one on its day', () => {
    expect(newDraft('calendar.familie', at('2026-11-06T23:30'))).toMatchObject({ startDate: '2026-11-06', startTime: '23:30', endDate: '2026-11-07', endTime: '00:30', allDay: false })
    expect(newDraft('c', at('2026-11-06T00:00'), true)).toMatchObject({ startDate: '2026-11-06', endDate: '2026-11-06', allDay: true })
  })

  it('opens an event with its inclusive last day', () => {
    const e = toEvent('c', { summary: 'Urlaub', start: { date: '2026-11-05' }, end: { date: '2026-11-08' } }, 0)!
    expect(draftOf(e)).toMatchObject({ title: 'Urlaub', startDate: '2026-11-05', endDate: '2026-11-07', allDay: true })
  })

  it('moves the end along with the start', () => {
    const d = { ...newDraft('c', at('2026-11-06T10:00')), endTime: '12:30' }
    expect(moveStart(d, '2026-11-07', '22:00')).toMatchObject({ startDate: '2026-11-07', startTime: '22:00', endDate: '2026-11-08', endTime: '00:30' })
    const all = { ...newDraft('c', at('2026-11-06T00:00'), true), endDate: '2026-11-08' }
    expect(moveStart(all, '2026-11-10', '')).toMatchObject({ startDate: '2026-11-10', endDate: '2026-11-12' })
  })

  it('builds what HA saves: dates with the end a day later, or local times with their offset', () => {
    const all = { ...newDraft('c', at('2026-11-06T00:00'), true), title: ' Urlaub ', endDate: '2026-11-07' }
    expect(draftPayload(all)).toEqual({ event: { summary: 'Urlaub', dtstart: '2026-11-06', dtend: '2026-11-08' } })
    const timed = { ...newDraft('c', at('2026-11-06T10:00')), title: 'Zahnarzt', location: 'Praxis' }
    expect(draftPayload(timed)).toEqual({ event: { summary: 'Zahnarzt', dtstart: localIso(at('2026-11-06T10:00')), dtend: localIso(at('2026-11-06T11:00')), location: 'Praxis' } })
    expect(localIso(at('2026-11-06T10:00'))).toMatch(/^2026-11-06T10:00:00[+-]\d\d:\d\d$/)
    expect(draftPayload({ ...timed, title: '  ' })).toEqual({ error: 'title' })
    expect(draftPayload({ ...timed, endTime: '09:00' })).toEqual({ error: 'end' })
  })
})

describe('people view', () => {
  const state = (entity_id: string, friendly_name: string) => [entity_id, { entity_id, state: 'off', attributes: { friendly_name } }]
  const hass = { states: Object.fromEntries([
    state('person.annie', 'Anna Miller'), state('person.ben', 'Ben Miller'), state('person.chris_m', 'Chris Miller'),
    state('person.kiosk', 'Kiosk'),
    state('calendar.familie', 'Familie'), state('calendar.anna_work', 'Anna Work'), state('calendar.cmiller_example_com', 'Cmiller@example.com'),
    state('calendar.ben_stundenplan', 'Ben Alexander Miller Stundenplan'),
  ]) } as unknown as HomeAssistant
  const persons = ['person.annie', 'person.ben', 'person.chris_m', 'person.kiosk']

  it('gives each person the calendars with their first name, and a pupil their timetable', () => {
    const people = peopleCalendars(hass, persons, ['calendar.familie', 'calendar.anna_work', 'calendar.cmiller_example_com'],
      [{ name: 'Ben', timetable: 'calendar.ben_stundenplan' }])
    expect(people).toEqual([
      { person: 'person.annie', calendars: ['calendar.anna_work'] },
      { person: 'person.ben', calendars: ['calendar.ben_stundenplan'], school: ['calendar.ben_stundenplan'] },
    ])
  })

  it('takes calendar_people as given, and an empty list leaves the person out', () => {
    const people = peopleCalendars(hass, persons, ['calendar.anna_work'], [],
      { 'person.chris_m': ['calendar.cmiller_example_com'], 'person.annie': [] })
    expect(people).toEqual([{ person: 'person.chris_m', calendars: ['calendar.cmiller_example_com'] }])
  })

  it('puts a shared event into the column of the one person it names', () => {
    const names = ['person.annie', 'person.ben'].map(person => ({ person, names: firstNames(hass, person) }))
    expect(aboutWhom('Zahnarzt Ben', names)).toBe('person.ben')
    expect(aboutWhom('Yoga mit Annie', names)).toBe('person.annie')
    expect(aboutWhom('Ben und Anna ins Kino', names)).toBeUndefined()
    expect(aboutWhom('Elternabend', names)).toBeUndefined()
  })

  it('makes a school day one block from the first to the last lesson held', () => {
    const at = (h: number, m: number) => new Date(2026, 11, 3, h, m)
    const lesson = (title: string, h: number, m: number, minutes = 45): CalEvent =>
      ({ id: `${h}${m}`, calendar: 'calendar.s', title, start: at(h, m), end: new Date(at(h, m).getTime() + minutes * 60_000), allDay: false, recurring: false })
    const events = [lesson('❌ Mathe (entfällt)', 8, 0), lesson('Deutsch', 8, 50), lesson('Sport', 9, 50, 90), lesson('Englisch', 14, 30)]
    const merged = mergeLessons(events, ['calendar.s'], 'Schule', d => `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`)
    expect(merged.map(e => [e.title, e.start.getHours(), e.start.getMinutes(), e.end.getHours(), e.end.getMinutes()])).toEqual([
      ['Schule', 8, 50, 11, 20], ['Schule', 14, 30, 15, 15],
    ])
    expect(merged[0]!.description).toContain('8:00 ❌ Mathe (entfällt)')
  })
})

describe('day check', () => {
  const day = at('2026-11-06T00:00')
  let n = 0
  const ev = (title: string, from: string, to: string, calendar = 'c'): CalEvent =>
    ({ id: `${++n}`, calendar, title, start: at(`2026-11-06T${from}`), end: at(`2026-11-06T${to}`), allDay: false, recurring: false })

  it('finds a person booked twice, but not one event kept in two calendars', () => {
    const hints = dayCheck([{ person: 'person.anna', pupil: false, events: [
      ev('Dentist', '10:00', '11:00'), ev('Meeting', '10:30', '11:30'), ev('Bins', '07:00', '07:30', 'a'), ev('Bins', '07:00', '07:30', 'b'),
    ] }], day)
    expect(hints).toEqual([expect.objectContaining({ kind: 'double', person: 'person.anna' })])
  })

  it('asks who picks up when a pupil is done and every adult has an event', () => {
    const ben = { person: 'person.ben', pupil: true, events: [ev('School', '08:00', '13:15'), ev('Football', '15:00', '16:00')] }
    const anna = { person: 'person.anna', pupil: false, events: [ev('Work', '09:00', '14:00')] }
    const chris = { person: 'person.chris', pupil: false, events: [ev('Shopping', '13:00', '13:30'), ev('Meeting', '15:30', '17:00')] }
    const hints = dayCheck([ben, anna, chris], day).filter(h => h.kind === 'pickup')
    // 13:15 both adults are busy, 16:00 only Chris
    expect(hints).toEqual([expect.objectContaining({ person: 'person.ben', at: at('2026-11-06T13:15') })])
    // Football right after school: no pickup in between
    const straight = dayCheck([{ ...ben, events: [ev('School', '08:00', '13:15'), ev('Football', '13:20', '14:00')] }, anna], day)
    expect(straight.filter(h => h.kind === 'pickup').map(h => h.kind === 'pickup' && h.at)).toEqual([])
  })

  it('says when everyone is out at once, from 15 minutes on', () => {
    const hints = dayCheck([
      { person: 'person.ben', pupil: true, events: [ev('School', '08:00', '13:15')] },
      { person: 'person.anna', pupil: false, events: [ev('Work', '09:00', '10:00'), ev('Lunch', '13:05', '14:00')] },
    ], day)
    expect(hints.filter(h => h.kind === 'away')).toEqual([{ kind: 'away', from: at('2026-11-06T09:00'), to: at('2026-11-06T10:00') }])
  })

  it('leaves out what is over', () => {
    const hints = dayCheck([{ person: 'person.anna', pupil: false, events: [ev('A', '10:00', '11:00'), ev('B', '10:30', '11:30')] }], day, at('2026-11-06T12:00'))
    expect(hints).toEqual([])
  })
})
