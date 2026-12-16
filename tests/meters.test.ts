import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearUsage, formatVolume, levelOf, loadPast, loadToday, loadUsage, meterSources, pastFresh, todayOf, usageOf, usualPower, usualSoFar } from '../src/meters'
import type { HomeAssistant } from '../src/types'

const hass = (ids: string[], callWS?: unknown) => ({ states: Object.fromEntries(ids.map(id => [id, { entity_id: id, state: '1', attributes: {} }])), callWS }) as unknown as HomeAssistant

describe('meters', () => {
  afterEach(() => clearUsage())

  it('takes gas and water from the energy settings, only meters that exist', () => {
    const prefs = { energy_sources: [
      { type: 'grid', stat_rate: 'sensor.netz' },
      { type: 'gas', stat_energy_from: 'sensor.gas', stat_rate: 'sensor.gas_flow', number_energy_price: 0.9 },
      { type: 'water', stat_energy_from: 'sensor.gone', stat_rate: null },
    ] }
    expect(meterSources(hass(['sensor.gas', 'sensor.gas_flow']), prefs)).toEqual([{ kind: 'gas', meters: ['sensor.gas'], rates: ['sensor.gas_flow'], price: 0.9 }])
  })

  it('sums today from midnight, keeps the last day per hour and the month', async () => {
    const now = new Date(2026, 10, 12, 10, 30).getTime()
    const midnight = new Date(2026, 10, 12).getTime()
    const callWS = vi.fn(async (msg: { period: string }) => msg.period === 'month'
      ? { 'sensor.gas': [{ start: midnight, change: 40 }] }
      : { 'sensor.gas': [{ start: midnight - 2 * 3600_000, change: 1 }, { start: midnight + 3600_000, change: 0.5 }, { start: midnight + 9 * 3600_000, change: 0.25 }] })
    await loadUsage(hass(['sensor.gas'], callWS), ['sensor.gas'], now)
    expect(callWS).toHaveBeenCalledTimes(2)
    expect(usageOf(['sensor.gas'])).toEqual({ today: 0.75, month: 40, hours: [[midnight - 2 * 3600_000, 1], [midnight + 3600_000, 0.5], [midnight + 9 * 3600_000, 0.25]] })
  })

  it('asks a counter for its change since midnight once, again after ten minutes or on a new day', async () => {
    const now = new Date(2026, 10, 12, 10, 30).getTime()
    const callWS = vi.fn(async () => ({ change: 0.84 }))
    const h = hass(['sensor.waschmaschine_energie'], callWS)
    await loadToday(h, 'sensor.waschmaschine_energie', now)
    await loadToday(h, 'sensor.waschmaschine_energie', now + 60_000)
    expect(callWS).toHaveBeenCalledTimes(1)
    expect(callWS).toHaveBeenCalledWith({ type: 'recorder/statistic_during_period', statistic_id: 'sensor.waschmaschine_energie', calendar: { period: 'day' }, types: ['change'] })
    expect(todayOf('sensor.waschmaschine_energie')).toBe(0.84)
    await loadToday(h, 'sensor.waschmaschine_energie', now + 11 * 60_000)
    expect(callWS).toHaveBeenCalledTimes(2)
    // No statistics for it (or no access): nothing to show, and no error
    callWS.mockRejectedValueOnce(new Error('no'))
    await loadToday(h, 'sensor.waschmaschine_energie', now + 22 * 60_000)
    expect(todayOf('sensor.waschmaschine_energie')).toBeUndefined()
  })

  it('shows a day of water in litres, gas in m³', () => {
    expect(formatVolume(0.227, 'm³', 'water', 'de')).toEqual({ value: '227', unit: 'L' })
    expect(formatVolume(1.234, 'm³', 'gas', 'de')).toEqual({ value: '1,23', unit: 'm³' })
    expect(formatVolume(3.84, 'm³', 'water', 'de')).toEqual({ value: '3,84', unit: 'm³' })
  })

  describe('what is usual', () => {
    // 14 December 2026, 18:26: today's figure covers the hours up to 18:00
    const now = new Date(2026, 11, 14, 18, 26).getTime()
    const day = (back: number, hour = 0) => { const d = new Date(2026, 11, 14 - back); d.setHours(hour); return d.getTime() }

    it('asks for the hours of the last 14 days before today, power in watts', async () => {
      const callWS = vi.fn(async () => ({}))
      await loadPast(hass(['sensor.p'], callWS), ['sensor.p'], 'mean', now)
      expect(callWS).toHaveBeenCalledWith({
        type: 'recorder/statistics_during_period', start_time: new Date(day(14)).toISOString(), end_time: new Date(day(0)).toISOString(),
        statistic_ids: ['sensor.p'], period: 'hour', types: ['mean'], units: { power: 'W' },
      })
      expect(pastFresh(['sensor.p'], 'mean', now + 30 * 60_000)).toBe(true)
      expect(pastFresh(['sensor.p'], 'mean', now + 61 * 60_000)).toBe(false)
    })

    it('takes the median of the days up to the same hour, and of whole days', async () => {
      // Each day: 1 m³ before 18:00 and 1 m³ after; one day away with nothing, one with guests
      const rows = Array.from({ length: 14 }, (_, i) => 14 - i).flatMap(back => back === 3 ? []
        : back === 5 ? [{ start: day(back, 10), change: 9 }]
        : [{ start: day(back, 7), change: 1 }, { start: day(back, 18), change: 1 }])
      await loadPast(hass(['sensor.gas'], async () => ({ 'sensor.gas': rows })), ['sensor.gas'], 'change', now)
      expect(usualSoFar(['sensor.gas'], now)).toEqual({ soFar: 1, day: 2 })
    })

    it('has no usual figure with fewer than four days of data', async () => {
      const rows = [1, 2, 3].map(back => ({ start: day(back, 7), change: 1 }))
      await loadPast(hass(['sensor.gas'], async () => ({ 'sensor.gas': rows })), ['sensor.gas'], 'change', now)
      expect(usualSoFar(['sensor.gas'], now)).toBeUndefined()
    })

    it('sums the power sensors in the same hour of each day and takes the median', async () => {
      const a = Array.from({ length: 14 }, (_, i) => ({ start: day(i + 1, 18), mean: 200 + i }))
      const b = Array.from({ length: 14 }, (_, i) => ({ start: day(i + 1, 18), mean: 100 }))
      const other = [{ start: day(1, 17), mean: 5000 }]
      await loadPast(hass(['sensor.a', 'sensor.b'], async () => ({ 'sensor.a': [...a, ...other], 'sensor.b': b })), ['sensor.a', 'sensor.b'], 'mean', now)
      expect(usualPower(['sensor.a', 'sensor.b'], now)).toBe(306.5)
    })

    it('rates a figure against what is usual, a small difference being none', () => {
      expect(levelOf(5, 6, 0.1)).toBe('usual')
      expect(levelOf(8, 6, 0.1)).toBe('more')
      expect(levelOf(13, 6, 0.1)).toBe('much')
      expect(levelOf(3, 6, 0.1)).toBe('less')
      // A flush at night when usually nothing runs
      expect(levelOf(0.01, 0, 0.02)).toBe('usual')
      expect(levelOf(5, undefined, 0.1)).toBeUndefined()
    })

    it('rates against a limit instead when there is one', () => {
      expect(levelOf(7, 1, 0.1, 10)).toBe('usual')
      expect(levelOf(8, 1, 0.1, 10)).toBe('more')
      expect(levelOf(10, 1, 0.1, 10)).toBe('much')
      expect(levelOf(3, undefined, 0.1, 10)).toBe('usual')
    })
  })
})
