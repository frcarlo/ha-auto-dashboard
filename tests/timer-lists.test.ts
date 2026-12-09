import { describe, expect, it, vi } from 'vitest'
import { listTimerLeft, shownTimers, timerEntities, withVoiceTimers, type ListTimer } from '../src/timer-lists'
import { homeStatus, timerLeft } from '../src/model'
import { createHass } from '../dev/mock'

const now = Date.parse('2026-12-09T12:00:00Z')
const list = { entity_id: 'timer_list.kuche', state: '1', attributes: { friendly_name: 'Wandtablet Timer' }, last_changed: '' }
const timers: ListTimer[] = [
  { timer_id: 'a', name: 'Pizza', status: 'active', created_duration: 900, finishes_at: '2026-12-09T12:07:00Z', remaining: 999 },
  { timer_id: 'b', name: null, status: 'paused', created_duration: 600, paused_remaining: 312 },
  { timer_id: 'c', name: 'Eier', status: 'finished', created_duration: 420, ended_at: '2026-12-09T11:58:00Z' },
  { timer_id: 'd', name: 'Alt', status: 'finished', created_duration: 60, ended_at: '2026-12-09T11:40:00Z' },
  { timer_id: 'e', name: 'Weg', status: 'cancelled', created_duration: 60, ended_at: '2026-12-09T11:59:00Z' },
]
const tick = () => new Promise(r => setTimeout(r, 0))

describe('voice timers', () => {
  it('count down from the finish time, hold while paused and stand at zero once they rang', () => {
    expect(listTimerLeft(timers[0]!, now)).toBe(420_000)
    expect(listTimerLeft(timers[1]!, now)).toBe(312_000)
    expect(listTimerLeft(timers[2]!, now)).toBe(0)
  })

  it('show running and paused timers, a rung one for five minutes, a cancelled one not', () => {
    expect(shownTimers(timers, now).map(t => t.timer_id)).toEqual(['a', 'b', 'c'])
  })

  it('become entities of their list for the timer chip, the rung one first', () => {
    const entities = timerEntities(list, timers, now)
    expect(entities.map(e => e.entity_id)).toEqual(['timer_list.kuche', 'timer_list.kuche', 'timer_list.kuche'])
    expect(entities.map(e => timerLeft(e, now))).toEqual([420_000, 312_000, 0])
    // The list itself only counts: no countdown of its own
    expect(timerLeft(list, now)).toBeUndefined()
    // The chip sorts by the clock: hold it at the fixture's time
    vi.useFakeTimers({ toFake: ['Date'], now })
    const chip = homeStatus(entities).find(i => i.key === 'timers')!
    vi.useRealTimers()
    expect(chip.entities.map(e => e.attributes.timer_id)).toEqual(['c', 'b', 'a'])
    expect(entities[1]!.attributes.friendly_name).toBeUndefined()
  })

  it("fetch the satellite's list and leave its next-timer sensor out, which would count twice", async () => {
    const hass = createHass(true)
    const all = Object.values(hass.states).filter(e => e.entity_id.startsWith('timer_list.') || e.entity_id.startsWith('sensor.kuche_wandtablet') || e.entity_id === 'timer.nudeln')
    let changed = 0
    // The first look asks the list; the answer comes a moment later
    const first = withVoiceTimers(hass, all, Date.now(), () => changed++)
    expect(first.some(e => e.entity_id === 'sensor.kuche_wandtablet_vs_next_timer')).toBe(false)
    await tick()
    expect(changed).toBe(1)
    const next = withVoiceTimers(hass, all, Date.now(), () => changed++)
    const voice = next.filter(e => e.attributes.list_timer)
    expect(voice.map(e => e.attributes.timer_id)).toEqual(['v1', 'v2', 'v3'])
    expect(homeStatus(next).find(i => i.key === 'timers')!.entities.length).toBe(4)
  })
})
