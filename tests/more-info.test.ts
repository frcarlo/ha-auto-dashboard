import { describe, expect, it } from 'vitest'
import { cardReady, moreInfoFor, ruleOf, withEntity, type MoreInfoSettings } from '../src/more-info'

const players = [{ entity: 'media_player.buero', name: 'Büro', ma: true }]

describe('more_info rules', () => {
  it('opens the player for a music speaker without any rule', () => {
    expect(moreInfoFor({ players, details: true }, 'media_player.buero')).toEqual({ kind: 'player' })
    expect(moreInfoFor({ players }, 'media_player.buero')).toEqual({ kind: 'player' })
  })

  it('leaves other speakers and other types to HA without a rule', () => {
    expect(moreInfoFor({ players }, 'media_player.tv')).toBeUndefined()
    expect(moreInfoFor({ players }, 'light.kitchen')).toBeUndefined()
    expect(moreInfoFor(undefined, 'media_player.buero')).toBeUndefined()
  })

  it.each([
    ['alarm_control_panel', 'alarm'],
    ['person', 'person'],
    ['device_tracker', 'person'],
    ['script', 'run'],
    ['scene', 'run'],
    ['automation', 'run'],
    ['update', 'update'],
    ['input_number', 'helper'],
    ['number', 'helper'],
    ['input_select', 'helper'],
    ['select', 'helper'],
    ['input_datetime', 'helper'],
    ['input_text', 'helper'],
    ['text', 'helper'],
    ['button', 'helper'],
    ['input_button', 'helper'],
    ['timer', 'helper'],
    ['counter', 'helper'],
    ['siren', 'helper'],
    ['media_player', 'media'],

    ['sensor', 'reading'], ['switch', 'switch'], ['input_boolean', 'switch'], ['fan', 'switch'], ['cover', 'cover'],
  ])('opens the %s detail only when enabled and respects overrides', (domain, card) => {
    const entity = domain + '.test'
    const settings = { players, details: true }
    expect(moreInfoFor(settings, entity)).toEqual({ kind: 'card', card: { type: 'custom:ad-' + card + '-detail', entity } })
    expect(moreInfoFor({ players }, entity)).toBeUndefined()
    expect(moreInfoFor({ ...settings, rules: { [domain]: false } }, entity)).toBeUndefined()
    expect(moreInfoFor({ ...settings, rules: { [entity]: { type: 'tile' } } }, entity)).toEqual({ kind: 'card', card: { type: 'tile', entity } })
  })

  it('opens the own dial for thermostats too, and nothing own for other types', () => {
    expect(moreInfoFor({ players, details: true }, 'climate.bad')).toEqual({ kind: 'card', card: { type: 'custom:ad-climate-detail', entity: 'climate.bad' } })
    expect(moreInfoFor({ players, details: true, rules: { climate: false } }, 'climate.bad')).toBeUndefined()
    expect(moreInfoFor({ players, details: true }, 'event.bad')).toBeUndefined()
  })

  it('opens the own dial for lights when the dashboard has it, unless a rule says otherwise', () => {
    expect(moreInfoFor({ players, details: true }, 'light.kitchen')).toEqual({ kind: 'card', card: { type: 'custom:ad-light-detail', entity: 'light.kitchen' } })
    expect(moreInfoFor({ players, details: true, rules: { light: false } }, 'light.kitchen')).toBeUndefined()
    expect(moreInfoFor({ players, details: true, rules: { 'light.kitchen': false } }, 'light.kitchen')).toBeUndefined()
    expect(moreInfoFor({ players, details: true, rules: { light: { type: 'tile' } } }, 'light.kitchen')).toEqual({ kind: 'card', card: { type: 'tile', entity: 'light.kitchen' } })
  })

  it('false keeps HA\'s dialog, also for music speakers', () => {
    expect(moreInfoFor({ players, rules: { media_player: false } }, 'media_player.buero')).toBeUndefined()
  })

  it('a card for a device type gets the tapped entity', () => {
    const s: MoreInfoSettings = { players, rules: { light: { type: 'custom:mushroom-light-card', show_brightness_control: true } } }
    expect(moreInfoFor(s, 'light.kitchen')).toEqual({
      kind: 'card', card: { type: 'custom:mushroom-light-card', show_brightness_control: true, entity: 'light.kitchen' },
    })
  })

  it('an entity\'s own rule beats its type\'s, false included', () => {
    const rules = { media_player: { type: 'custom:mini-media-player' }, 'media_player.buero': 'player' as const, 'media_player.tv': false as const }
    expect(ruleOf(rules, 'media_player.buero')).toBe('player')
    expect(moreInfoFor({ players, rules }, 'media_player.buero')).toEqual({ kind: 'player' })
    expect(moreInfoFor({ players, rules }, 'media_player.tv')).toBeUndefined()
    expect(moreInfoFor({ players, rules }, 'media_player.kueche')).toEqual({ kind: 'card', card: { type: 'custom:mini-media-player', entity: 'media_player.kueche' } })
  })

  it('the player is for speakers only', () => {
    expect(moreInfoFor({ players, rules: { light: 'player' } }, 'light.kitchen')).toBeUndefined()
    expect(moreInfoFor({ players, rules: { media_player: 'player' } }, 'media_player.tv')).toEqual({ kind: 'player' })
  })

  it('ignores a card without a type', () => {
    expect(moreInfoFor({ players: [], rules: { light: { type: ' ' } } }, 'light.kitchen')).toBeUndefined()
  })

  it('keeps an entity or entities the card names itself', () => {
    expect(withEntity({ type: 'entities', entities: ['light.a'] }, 'light.b')).toEqual({ type: 'entities', entities: ['light.a'] })
    expect(withEntity({ type: 'tile', entity: 'light.a' }, 'light.b')).toEqual({ type: 'tile', entity: 'light.a' })
  })

  it('a custom card has to be loaded, HA\'s own cards always can', () => {
    const defined = (name: string) => name === 'mushroom-light-card'
    expect(cardReady('custom:mushroom-light-card', defined)).toBe(true)
    expect(cardReady('custom:mini-media-player', defined)).toBe(false)
    expect(cardReady('tile', defined)).toBe(true)
  })
})

describe('a TV\'s remote on tap', () => {
  const tv = { name: 'TV', area: 'wohnzimmer', entity: 'media_player.tv', remote: 'remote.tv', keys: 'androidtv_remote' as const, others: ['media_player.tv_adb'] }
  const settings: MoreInfoSettings = { players: [], tvs: [tv], tv_apps: [{ name: 'Netflix', package: 'com.netflix.ninja' }] }

  it('opens the remote for the TV, its remote and the same set through another integration', () => {
    for (const id of ['media_player.tv', 'remote.tv', 'media_player.tv_adb']) {
      expect(moreInfoFor(settings, id)).toEqual({ kind: 'card', card: { type: 'custom:ad-tv', tv, apps: settings.tv_apps } })
    }
    expect(moreInfoFor(settings, 'media_player.kuche')).toBeUndefined()
  })

  it('leaves a TV with a rule of its own to the rule', () => {
    expect(moreInfoFor({ ...settings, rules: { 'media_player.tv': false } }, 'media_player.tv')).toBeUndefined()
    expect(moreInfoFor({ ...settings, rules: { media_player: { type: 'custom:mini-media-player' } } }, 'media_player.tv'))
      .toEqual({ kind: 'card', card: { type: 'custom:mini-media-player', entity: 'media_player.tv' } })
  })
})
