import { describe, expect, it } from 'vitest'
import { generateDashboard } from '../src/strategy'
import { findSatellites } from '../src/satellites'
import { createHass } from '../dev/mock'

describe('voice satellites', () => {
  it('gather their player, timers, microphone, settings and readings', () => {
    const [echo] = findSatellites(createHass(true)).filter(s => s.device === 'dev-echo')
    expect(echo).toMatchObject({
      area: 'kinderzimmer', satellite: 'assist_satellite.echo_kinderzimmer_assist_satellit', player: 'media_player.echo_kinderzimmer',
      timers: 'timer_list.echo_kinderzimmer_timer', mute: 'binary_sensor.echo_kinderzimmer_microphone_muted',
    })
    // Settings are hidden on a room page, but the card's window shows them, before the readings
    expect(echo!.settings).toEqual([
      'select.echo_kinderzimmer_assistent', 'select.echo_kinderzimmer_aktivierungswort', 'select.echo_kinderzimmer_sprechpausen_erkennung',
      'binary_sensor.echo_kinderzimmer_microphone_muted', 'sensor.echo_kinderzimmer_ambient_light',
    ])
  })

  it('show as one card in their room, their player no longer a tile of its own', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    const room = views.find(v => String(v.path).includes('kinderzimmer'))!
    const cards = (room.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards)
    expect(cards.filter(c => c.type === 'custom:ad-satellite').map(c => c.satellite.device)).toEqual(['dev-echo'])
    expect(cards.some(c => c.entity === 'media_player.echo_kinderzimmer')).toBe(false)
  })

  it('stay out when assist_satellite is a hidden domain', () => {
    expect(findSatellites(createHass(true), { domains: ['assist_satellite'] })).toEqual([])
  })
})
