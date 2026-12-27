import { describe, expect, it } from 'vitest'
import { cleanConfig, normalizeConfig } from '../src/config'

describe('cleanConfig', () => {
  it('drops defaults and empty values but keeps type and users', () => {
    expect(cleanConfig({
      type: 'custom:harmony-strategy', title: '', theme: 'auto', look: 'harmony', glass: false, nav_position: 'bottom',
      areas: [], floors: ['og'], hide_domains: [],
      users: { u1: { areas: [], access: 'full' }, default: { access: 'no_critical' } },
    })).toEqual({
      type: 'custom:harmony-strategy', floors: ['og'],
      users: { u1: {}, default: { access: 'no_critical' } },
    })
  })

  it('keeps non-default choices', () => {
    expect(cleanConfig({ type: 'custom:harmony-strategy', theme: 'dark', look: 'paper', glass: true, nav_position: 'left' }))
      .toEqual({ type: 'custom:harmony-strategy', theme: 'dark', look: 'paper', glass: true, nav_position: 'left' })
  })

  it('keeps a page with only a picture, drops empty pages', () => {
    expect(cleanConfig({
      type: 'custom:harmony-strategy',
      pages: {
        music: { background_image: ' /local/konzert.jpg ', cards: { top: [] } },
        lights: { background_image: ' ' },
        home: { cards: { top: [{ type: 'markdown' }], bottom: [] } },
      },
    })).toEqual({
      type: 'custom:harmony-strategy',
      pages: { music: { background_image: '/local/konzert.jpg' }, home: { cards: { top: [{ type: 'markdown' }] } } },
    })
  })
})

describe('room settings', () => {
  it('drops empty lists, empty card slots and rooms left empty', () => {
    const out = cleanConfig({
      type: 'custom:harmony-strategy',
      rooms: {
        wohnzimmer: { hide_groups: [], order: ['light.a'], cards: { top: [], bottom: [{ type: 'markdown' }] } },
        kuche: { hide_groups: [], cards: {} },
      },
    })
    expect(out.rooms).toEqual({ wohnzimmer: { order: ['light.a'], cards: { bottom: [{ type: 'markdown' }] } } })
  })
})

describe('normalizeConfig', () => {
  it('turns single values into lists, also in user rules and rooms', () => {
    const out = normalizeConfig({
      type: 'custom:harmony-strategy',
      hide_areas: 'controlroom' as unknown as string[],
      users: { leni: { areas: 'zimmer' as unknown as string[] } },
      rooms: { bad: { hide_groups: 'sensor' as never } },
    })
    expect(out.hide_areas).toEqual(['controlroom'])
    expect(out.users!.leni!.areas).toEqual(['zimmer'])
    expect(out.rooms!.bad!.hide_groups).toEqual(['sensor'])
  })

  it('takes single values for pages, calendars and TV apps', () => {
    const out = normalizeConfig({ type: 'custom:harmony-strategy', hide_pages: 'music' as never, calendars: 'calendar.familie' as never, tv_apps: 'netflix' as never })
    expect(out).toMatchObject({ hide_pages: ['music'], calendars: ['calendar.familie'], tv_apps: ['netflix'] })
  })

  it('reads the old read_only and control_critical as access, the new key winning', () => {
    const old = (rule: Record<string, unknown>) =>
      normalizeConfig({ type: 'custom:harmony-strategy', users: { u: rule as never } }).users!.u
    expect(old({ read_only: true })).toEqual({ access: 'read_only' })
    expect(old({ control_critical: false })).toEqual({ access: 'no_critical' })
    expect(old({ read_only: true, control_critical: false })).toEqual({ access: 'read_only' })
    expect(old({ read_only: false, control_critical: true })).toEqual({})
    expect(old({ read_only: true, access: 'no_critical' })).toEqual({ access: 'no_critical' })
  })
})
