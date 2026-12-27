import { describe, expect, it } from 'vitest'
import { generateDashboard, ownSections } from '../src/strategy'
import { findCameras, detectionsFrom, detectionKind, isFaceEntity } from '../src/cameras'
import { createHass } from '../dev/mock'
import { cleanConfig } from '../src/config'


/** The cards inside a row, and the rooms' cards inside an index (folded ones too) */
const unpack = (c: Record<string, any>): Record<string, any>[] => c.type === 'custom:ad-row' ? c.cards
  : c.type === 'custom:ad-room-index' ? c.groups.flatMap((g: any) => g.rooms.flatMap((r: any) => [...r.cards, ...(r.fold ?? [])]))
  : [c]

describe('generateDashboard', () => {
  it('builds home, domain and room views from the registries', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    const paths = views.map(v => v.path)
    expect(paths.slice(0, 5)).toEqual(['home', 'lights', 'climate', 'covers', 'security'])
    expect(paths).toContain('area-wohnzimmer')
    // Only Home is a top-level view, so HA shows no tab bar
    expect(views.filter(v => !v.subview).map(v => v.path)).toEqual(['home'])
  })

  it("takes the dashboard's name from HA's dashboard list when it has no title of its own", async () => {
    const hass = { ...createHass(true), panels: { lovelace: { url_path: 'lovelace', title: 'Übersicht' } } }
    const named = await generateDashboard({ type: 'custom:harmony-strategy' }, hass)
    expect(named.title).toBe('Übersicht')
    const own = await generateDashboard({ type: 'custom:harmony-strategy', title: 'Jonathan' }, hass)
    // HA's header shows Home's title, as Home is the only top-level view
    expect([own.title, own.views[0]!.title]).toEqual(['Jonathan', 'Jonathan'])
    expect((await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))).title).toBe('Zuhause')
  })

  it('puts one room card per area under its floor, top floor first', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    const sections = views[0]!.sections as { cards: Record<string, any>[] }[]
    const floors = sections.slice(1, -1).map(s => s.cards[0]!.heading)
    expect(floors).toEqual(['Obergeschoss', 'Erdgeschoss', 'Keller', 'Weitere Räume'])
    const rooms = sections.flatMap(s => s.cards).flatMap(unpack).filter(c => c.type === 'custom:ad-room-card').map(c => c.area)
    expect(new Set(rooms).size).toBe(rooms.length)
  })

  it('room cards show the area pictures unless room_pictures is off', async () => {
    const roomCards = async (config: Record<string, unknown>) => {
      const { views } = await generateDashboard({ type: 'custom:harmony-strategy', ...config }, createHass(true))
      return (views[0]!.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards).flatMap(unpack).filter(c => c.type === 'custom:ad-room-card')
    }
    expect((await roomCards({})).every(c => c.pictures === undefined)).toBe(true)
    const off = await roomCards({ room_pictures: false })
    expect(off.length && off.every(c => c.pictures === false)).toBe(true)
  })

  it('room cards can leave out camera stills and take a chosen picture; room pages can show it behind them', async () => {
    const generate = (config: Record<string, unknown>) => generateDashboard({ type: 'custom:harmony-strategy', ...config }, createHass(true))
    const roomCards = (views: { sections?: unknown }[]) => (views[0]!.sections as { cards: Record<string, any>[] }[])
      .flatMap(s => s.cards).flatMap(unpack).filter(c => c.type === 'custom:ad-room-card')
    const plain = await generate({})
    expect(roomCards(plain.views).every(c => c.cameras === undefined && c.picture === undefined)).toBe(true)
    expect(plain.views.find(v => v.path === 'area-bad')!.background).toBeUndefined()

    const set = await generate({ room_cameras: false, rooms: { bad: { card_picture: 'cinema' }, flur: { card_picture: 'nonsense' } } })
    const cards = roomCards(set.views)
    expect(cards.every(c => c.cameras === false)).toBe(true)
    expect(cards.find(c => c.area === 'bad')!.picture).toBe('cinema')
    expect(cards.find(c => c.area === 'flur')!.picture).toBeUndefined()

    // All room pages, one switched off, one with its own background_image that wins
    const bg = await generate({ room_backgrounds: true, rooms: { bad: { card_picture: 'cinema' }, kuche: { card_background: false }, flur: { background_image: '/local/flur.jpg' } } })
    const image = (path: string) => (bg.views.find(v => v.path === path)!.background as { image?: string } | undefined)?.image
    expect(image('area-bad')).toMatch(/^data:image\/webp/)
    expect(image('area-kuche')).toBeUndefined()
    expect(image('area-flur')).toBe('/local/flur.jpg')
    expect(image('area-kinderzimmer')).toMatch(/^data:image\/webp/)
    // Only one room, and none with room_pictures off
    const one = await generate({ rooms: { bad: { card_background: true } } })
    expect(one.views.filter(v => String(v.path).startsWith('area-') && v.background).map(v => v.path)).toEqual(['area-bad'])
    const none = await generate({ room_pictures: false, room_backgrounds: true })
    expect(none.views.filter(v => String(v.path).startsWith('area-') && v.background)).toHaveLength(0)
  })

  it('with home_background puts the bundled house behind Home only, unless a picture of the own is set', async () => {
    const generate = (config: Record<string, unknown>) => generateDashboard({ type: 'custom:harmony-strategy', ...config }, createHass(true))
    const homeImage = (d: { views: { path?: unknown; background?: unknown }[] }, path = 'home') =>
      (d.views.find(v => v.path === path)!.background as { image?: string } | undefined)?.image
    const on = await generate({ home_background: true })
    expect(homeImage(on)).toMatch(/^data:image\/webp/)
    expect(homeImage(on, 'lights')).not.toBe(homeImage(on))
    expect(homeImage(await generate({}))).toBeUndefined()
    expect(homeImage(await generate({ home_background: true, background_image: '/local/a.jpg' }))).toBe('/local/a.jpg')
    expect(homeImage(await generate({ home_background: true, pages: { home: { background_image: '/local/b.jpg' } } }))).toBe('/local/b.jpg')
  })

  it('with page_backgrounds puts a picture of its own behind each page, not Home, unless a picture of the own is set', async () => {
    const generate = (config: Record<string, unknown>) => generateDashboard({ type: 'custom:harmony-strategy', ...config }, createHass(true))
    const image = (d: { views: { path?: unknown; background?: unknown }[] }, path: string) =>
      (d.views.find(v => v.path === path)?.background as { image?: string } | undefined)?.image
    const on = await generate({ page_backgrounds: true })
    expect(image(on, 'lights')).toMatch(/^data:image\/webp/)
    expect(image(on, 'climate')).toMatch(/^data:image\/webp/)
    expect(image(on, 'climate')).not.toBe(image(on, 'lights'))
    expect(image(on, 'home')).toBeUndefined()
    expect(image(on, 'area-kuche')).toBeUndefined()
    expect(image(await generate({}), 'lights')).toBeUndefined()
    expect(image(await generate({ page_backgrounds: true, background_image: '/local/a.jpg' }), 'lights')).toBe('/local/a.jpg')
    expect(image(await generate({ page_backgrounds: true, pages: { lights: { background_image: '/local/b.jpg' } } }), 'lights')).toBe('/local/b.jpg')
  })

  it('with floor_tabs puts the floors as tabs into one card across the page instead', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', floor_tabs: true }, createHass(true))
    const sections = views[0]!.sections as { column_span?: number; cards: Record<string, any>[] }[]
    const tabs = sections.filter(s => s.cards.some(c => c.type === 'custom:ad-floor-tabs'))
    expect(tabs).toHaveLength(1)
    expect(tabs[0]!.column_span).toBe(4)
    const floors = tabs[0]!.cards[0]!.floors as { name: string; icon: string; rooms: { type: string }[] }[]
    expect(floors.map(f => [f.name, f.icon])).toEqual([
      ['Obergeschoss', 'mdi:home-floor-1'], ['Erdgeschoss', 'mdi:home-floor-0'], ['Keller', 'mdi:home-floor-b'], ['Weitere Räume', 'mdi:home-outline'],
    ])
    expect(floors.every(f => f.rooms.length && f.rooms.every(r => r.type === 'custom:ad-room-card'))).toBe(true)
    expect(sections.some(s => s.cards[0]?.heading === 'Obergeschoss')).toBe(false)
  })

  it('opens on the start floor when it is one of the tabs', async () => {
    const tabsOf = async (floor_start: string) => {
      const { views } = await generateDashboard({ type: 'custom:harmony-strategy', floor_tabs: true, floor_start }, createHass(true))
      return (views[0]!.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards).find(c => c.type === 'custom:ad-floor-tabs')!
    }
    expect((await tabsOf('eg')).start).toBe('eg')
    expect((await tabsOf('no_floor')).floors.at(-1).id).toBe('no_floor')
    expect((await tabsOf('dach')).start).toBeUndefined()
  })

  it('keeps one floor as it is, tabs or not', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', floor_tabs: true, floors: ['og'] }, createHass(true))
    const cards = (views[0]!.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards)
    expect(cards.some(c => c.type === 'custom:ad-floor-tabs')).toBe(false)
    expect(cards.some(c => c.type === 'custom:ad-room-card')).toBe(true)
  })

  it('shows the climate page as one card with the rooms by floor, each with its thermostat, readings and windows', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    const cards = (views.find(v => v.path === 'climate')!.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards).flatMap(unpack)
    const all = cards.filter(c => c.type === 'custom:ad-climate-rooms')
    expect(all).toHaveLength(1)
    const rooms = all[0]!.groups.flatMap((g: any) => g.rooms)
    expect(new Set(rooms.map((c: any) => c.area)).size).toBe(rooms.length)
    const living = rooms.find((c: any) => c.area === 'wohnzimmer')!
    expect(living.entities).toContain('climate.wohnzimmer')
    expect(living.windows).toEqual(['binary_sensor.wohnzimmer_fenster'])
    expect(cards.some(c => c.type === 'custom:ad-tile' && String(c.entity).startsWith('climate.wohnzimmer'))).toBe(false)
  })

  it('gives blinds and awnings of one room their own headings on the covers page', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    const cards = (views.find(v => v.path === 'covers')!.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards).flatMap(unpack)
    const kinds = cards.filter(c => c.type === 'custom:ad-group-heading' && c.minor)
    expect(kinds.map(c => [c.title, c.entities])).toEqual([['Beschattung', ['cover.esszimmer']], ['Markisen', ['cover.esszimmer_markise']]])
    expect(cards.find(c => c.type === 'custom:ad-group-heading' && c.title === 'Esszimmer')!.control).toBeUndefined()
  })

  it('applies hide_areas, hide_domains and the look options', async () => {
    const { views } = await generateDashboard(
      { type: 'custom:harmony-strategy', hide_areas: ['garage'], hide_domains: ['cover'], theme: 'light', glass: true },
      createHass(true),
    )
    const paths = views.map(v => v.path)
    expect(paths).not.toContain('area-garage')
    expect(paths).not.toContain('covers')
    const header = (views[0]!.sections as { cards: Record<string, any>[] }[])[0]!.cards[0]!
    expect(header).toMatchObject({ theme: 'light', glass: true })
  })

  it('look: paper reaches the cards and brings its own page, HArmony leaves the page to HA', async () => {
    const paper = await generateDashboard({ type: 'custom:harmony-strategy', look: 'paper', theme: 'light' }, createHass(true))
    const header = (paper.views[0]!.sections as { cards: Record<string, any>[] }[])[0]!.cards[0]!
    expect(header).toMatchObject({ look: 'paper' })
    expect(paper.views[0]!.background).toBe('#f2f2f1')
    // HA's heading card can't take the look, so paper draws its headings itself
    const cards = (view: Record<string, any>) => ((view.sections ?? []) as { cards: Record<string, any>[] }[]).flatMap(s => s.cards)
    expect(paper.views.flatMap(cards).some(c => c.type === 'heading')).toBe(false)
    expect(paper.views.flatMap(cards).filter(c => c.type === 'custom:ad-group-heading').every(c => c.look === 'paper')).toBe(true)
    const harmony = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    expect((harmony.views[0]!.sections as { cards: Record<string, any>[] }[])[0]!.cards[0]!.look).toBeUndefined()
    expect(harmony.views[0]!.background).toBeUndefined()
    expect(harmony.views.flatMap(cards).some(c => c.type === 'heading')).toBe(true)
  })

  it('hide_labels drops labelled entities from room pages and reaches the cards', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', hide_labels: ['technik'] }, createHass(true))
    const entities = (path: string) => JSON.stringify(views.find(v => v.path === path)!.sections)
    expect(entities('area-kuche')).not.toContain('switch.kuche_kaffee')
    expect(entities('area-kuche')).toContain('light.kuche')
    const cards = (views[0]!.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards).flatMap(unpack)
    expect(cards.find(c => c.type === 'custom:ad-status-bar')).toMatchObject({ hide_labels: ['technik'] })
    expect(cards.filter(c => c.type === 'custom:ad-room-card').every(c => c.hide_labels?.[0] === 'technik')).toBe(true)
  })
})

describe('filters and nav position', () => {
  const cards = (view: Record<string, unknown>) => (view.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards).flatMap(unpack)

  it('floors limits rooms, pages and the status bar to those floors', async () => {
    const { title, views } = await generateDashboard({ type: 'custom:harmony-strategy', floors: ['og'] }, createHass(true))
    expect(views.filter(v => String(v.path).startsWith('area-')).map(v => v.path)).toEqual(['area-schlafzimmer', 'area-bad', 'area-kinderzimmer'])
    expect(title).toBe('Zuhause')
    const home = cards(views[0]!)
    expect(home.find(c => c.type === 'custom:ad-status-bar')!.areas).toEqual(['schlafzimmer', 'bad', 'kinderzimmer'])
    // The header greets without listing rooms
    expect(home.find(c => c.type === 'custom:ad-header')!.scope).toBeUndefined()
    const lights = views.find(v => v.path === 'lights')!
    expect(cards(lights).filter(c => c.type === 'custom:ad-tile').map(c => c.entity)).toEqual(['light.schlafzimmer', 'light.bad'])
  })

  it('a single area puts its content on the home page', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', areas: ['wohnzimmer'] }, createHass(true))
    const home = cards(views[0]!)
    expect(home.some(c => c.type === 'custom:ad-room-card')).toBe(false)
    expect(home.filter(c => c.type === 'custom:ad-tile').length).toBeGreaterThan(5)
  })

  it('fails with a readable error when the filter matches nothing', async () => {
    await expect(generateDashboard({ type: 'custom:harmony-strategy', areas: ['gibtsnicht'] }, createHass(true)))
      .rejects.toThrow(/keine Räume/)
  })

  it('puts the nav first for the top position', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', nav_position: 'top' }, createHass(true))
    for (const view of views) {
      const first = (view.sections as { cards: Record<string, any>[] }[])[0]!.cards[0]!
      expect(first).toMatchObject({ type: 'custom:ad-nav-bar', position: 'top' })
    }
  })
})

describe('per-user rules', () => {
  const cards = (view: Record<string, unknown>) => (view.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards).flatMap(unpack)
  const asUser = (name: string, is_admin = false) => {
    const hass = createHass(true)
    hass.user = { id: `id-${name}`, name, is_admin }
    return hass
  }
  const users = {
    leni: { areas: ['schlafzimmer', 'wohnzimmer'], hide_pages: ['security' as const], access: 'no_critical' as const },
    gast: { access: 'read_only' as const },
  }

  it('narrows rooms and pages and passes the access level to every card', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', users }, asUser('Leni'))
    expect(views.map(v => v.path)).not.toContain('security')
    expect(views.filter(v => String(v.path).startsWith('area-')).map(v => v.path)).toEqual(['area-schlafzimmer', 'area-wohnzimmer'])
    const custom = views.flatMap(cards).filter(c => String(c.type).startsWith('custom:'))
    expect(custom.every(c => c.access === 'no_critical')).toBe(true)
  })

  it('read-only users get read_only cards; admins without an entry see everything', async () => {
    const guest = await generateDashboard({ type: 'custom:harmony-strategy', users }, asUser('Gast'))
    expect(cards(guest.views[0]!).find(c => c.type === 'custom:ad-header')!.access).toBe('read_only')
    const admin = await generateDashboard({ type: 'custom:harmony-strategy', users }, asUser('Francesco', true))
    expect(admin.views.flatMap(cards).some(c => 'access' in c)).toBe(false)
    expect(admin.views.map(v => v.path)).toContain('security')
  })

  it('still understands rules written before 1.0', async () => {
    const old = { gast: { read_only: true } } as never
    const guest = await generateDashboard({ type: 'custom:harmony-strategy', users: old }, asUser('Gast'))
    expect(cards(guest.views[0]!).find(c => c.type === 'custom:ad-header')!.access).toBe('read_only')
  })

  it('hide_pages on the dashboard hides pages for admins too, on top of the rules', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', hide_pages: ['cameras'], users }, asUser('Leni'))
    expect(views.map(v => v.path)).not.toContain('cameras')
    expect(views.map(v => v.path)).not.toContain('security')
    const admin = await generateDashboard({ type: 'custom:harmony-strategy', hide_pages: ['cameras', 'energy'] }, asUser('Francesco', true))
    expect(admin.views.map(v => v.path)).not.toContain('cameras')
    expect(admin.views.map(v => v.path)).not.toContain('energy')
    expect(admin.views.map(v => v.path)).toContain('security')
  })
})

describe('room page, favorites and scenes', () => {
  const cards = (view: Record<string, unknown>) => (view.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards).flatMap(unpack)

  it('room pages open with the room header and group headings with bulk controls', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    const room = cards(views.find(v => v.path === 'area-wohnzimmer')!)
    expect(room[0]).toMatchObject({ type: 'custom:ad-room-header', area: 'wohnzimmer' })
    expect(room[1]).toMatchObject({ type: 'custom:ad-status-bar', areas: ['wohnzimmer'], people: false, presence: true })
    const lights = room.find(c => c.type === 'custom:ad-group-heading' && c.title === 'Licht')
    expect(lights).toMatchObject({ control: 'toggle' })
    expect(lights!.entities).toHaveLength(2)
  })

  it('a room page opens with its scenes as a row of buttons, a scene without a room in the room of its lights', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    const kitchen = cards(views.find(v => v.path === 'area-kuche')!)
    const row = kitchen.find(c => c.type === 'custom:ad-scenes')
    expect(row).toMatchObject({ entities: ['scene.kuche_hell'] })
    // Before the lights, and no tile of its own
    expect(kitchen.indexOf(row!)).toBeLessThan(kitchen.findIndex(c => c.type === 'custom:ad-group-heading' && c.title === 'Licht'))
    expect(kitchen.some(c => c.type === 'custom:ad-tile' && c.entity === 'scene.kuche_hell')).toBe(false)
  })

  it('gives a room its timers as a row of buttons after the scenes, shortest first in the card', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    const kitchen = cards(views.find(v => v.path === 'area-kuche')!)
    const row = kitchen.find(c => c.type === 'custom:ad-timers')
    expect(row).toBeTruthy()
    expect([...row!.entities].sort()).toEqual(['timer.nudeln', 'timer.timer_10_minuten'])
    expect(kitchen.find(c => c.type === 'custom:ad-group-heading' && c.title === 'Timer')).toBeTruthy()
    expect(kitchen.indexOf(row!)).toBeGreaterThan(kitchen.findIndex(c => c.type === 'custom:ad-scenes'))
    expect(kitchen.some(c => c.type === 'custom:ad-tile' && String(c.entity).startsWith('timer.'))).toBe(false)
  })

  it('lights, covers and security list what happened today beside the tiles; climate does not', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    for (const path of ['lights', 'covers', 'security']) {
      const view = views.find(v => v.path === path)! as any
      const feed = view.sections.find((s: any) => s.cards.some((c: any) => c.type === 'custom:ad-activity'))
      expect(feed, path).toMatchObject({ column_span: 1 })
      expect(view.max_columns).toBe(3)
    }
    const lights = (views.find(v => v.path === 'lights') as any).sections.flatMap((s: any) => s.cards).find((c: any) => c.type === 'custom:ad-activity')
    expect(lights.entities.every((id: string) => id.startsWith('light.'))).toBe(true)
    expect(cards(views.find(v => v.path === 'climate')!).some(c => c.type === 'custom:ad-activity')).toBe(false)
  })

  it('sockets are a group of their own, each with its power and energy, and their readings leave the sensors', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    const room = cards(views.find(v => v.path === 'area-kuche')!)
    expect(room.find(c => c.type === 'custom:ad-group-heading' && c.title === 'Steckdosen')).toBeTruthy()
    expect(room.find(c => c.entity === 'switch.steckdose_kaffeemaschine')).toMatchObject({
      power: 'sensor.steckdose_kaffeemaschine_leistung', energy: 'sensor.steckdose_kaffeemaschine_energie',
    })
    expect(room.some(c => c.entity === 'sensor.steckdose_kaffeemaschine_spannung' || c.entity === 'sensor.steckdose_kaffeemaschine_leistung')).toBe(false)
  })

  it('domain pages get one heading per room linking to the room', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    const lights = cards(views.find(v => v.path === 'lights')!).filter(c => c.type === 'custom:ad-group-heading')
    expect(lights.find(c => c.title === 'Wohnzimmer')).toMatchObject({ path: 'area-wohnzimmer', sub: true, control: 'toggle' })
    expect(lights.find(c => c.title === 'Flur')!.control).toBeUndefined()
  })

  it('with page_floors: false the pages list the rooms without floor headings, in two halves', async () => {
    const hass = createHass(true)
    const floorNames = Object.values(hass.floors ?? {}).map(f => f.name)
    const byFloor = await generateDashboard({ type: 'custom:harmony-strategy' }, hass)
    const byRoom = await generateDashboard({ type: 'custom:harmony-strategy', page_floors: false }, hass)
    // Pages with an index group their rooms by floor in it, or keep them in one list
    const index = (views: typeof byRoom.views, path: string) => (views.find(v => v.path === path)!.sections as { cards: Record<string, any>[] }[])
      .flatMap(s => s.cards).find(c => c.type === 'custom:ad-room-index')!
    const indexed = (views: typeof byRoom.views, path: string) => index(views, path).groups
    for (const path of ['energy', 'security', 'lights', 'covers']) {
      expect(indexed(byFloor.views, path).some((g: any) => floorNames.includes(g.title))).toBe(true)
      expect(indexed(byRoom.views, path)).toHaveLength(1)
      expect(indexed(byRoom.views, path)[0].title).toBeUndefined()
    }
    // Lights count what is on, covers what is open, plainly; security warns
    expect(index(byFloor.views, 'lights')).toMatchObject({ badge: 'on', count_label: 'n_on' })
    expect(index(byFloor.views, 'covers')).toMatchObject({ badge: 'on', count_label: 'n_open' })
    expect(index(byFloor.views, 'security').badge).toBe('open')
    // The same tiles in the same order
    const tiles = (views: typeof byRoom.views) => cards(views.find(v => v.path === 'lights')!).filter(c => c.type === 'custom:ad-tile').map(c => c.entity)
    expect(tiles(byRoom.views)).toEqual(tiles(byFloor.views))
    // Climate lays its rooms out itself: by floor with their names, else in two halves without
    const groups = (views: typeof byRoom.views) => cards(views.find(v => v.path === 'climate')!).find(c => c.type === 'custom:ad-climate-rooms')!.groups
    expect(groups(byFloor.views).some((g: any) => floorNames.includes(g.title))).toBe(true)
    expect(groups(byRoom.views)).toHaveLength(2)
    expect(groups(byRoom.views).every((g: any) => g.title === undefined)).toBe(true)
  })

  it('favorites appear on Home and in their room; scenes default to all scenes', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', favorites: ['light.flur', 'script.gute_nacht'] }, createHass(true))
    const home = cards(views[0]!)
    const tiles = home.filter(c => c.type === 'custom:ad-tile').map(c => c.entity)
    expect(tiles).toEqual(['light.flur', 'script.gute_nacht'])
    expect(home.find(c => c.type === 'custom:ad-scenes')!.entities).toEqual(['scene.esszimmer_abendessen', 'scene.kuche_hell', 'scene.wohnzimmer_kino'])
    const flur = cards(views.find(v => v.path === 'area-flur')!)
    expect(flur.filter(c => c.entity === 'light.flur')).toHaveLength(2)
  })

  it('favorite rooms sit among the favorites on Home as room cards, in the given order', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', favorites: ['kuche', 'light.flur', 'gibts_nicht'] }, createHass(true))
    const section = (views[0]!.sections as { cards: Record<string, any>[] }[]).find(s => s.cards[0]?.icon === 'mdi:star-outline')!
    expect(section.cards.slice(1).map(c => [c.type, c.area ?? c.entity])).toEqual([['custom:ad-room-card', 'kuche'], ['custom:ad-tile', 'light.flur']])
    // A room's own page doesn't list itself as a favorite
    expect(cards(views.find(v => v.path === 'area-kuche')!).some(c => c.type === 'custom:ad-room-card')).toBe(false)
  })

  it('picked scenes replace the automatic list', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', scenes: ['script.gute_nacht'] }, createHass(true))
    expect(cards(views[0]!).find(c => c.type === 'custom:ad-scenes')!.entities).toEqual(['script.gute_nacht'])
  })
})

describe('groups by function and now playing', () => {
  const cards = (view: Record<string, unknown>) => (view.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards).flatMap(unpack)

  it('the covers page only has shading; garage and window drives go to security', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    const tiles = (path: string) => cards(views.find(v => v.path === path)!).filter(c => c.type === 'custom:ad-tile').map(c => c.entity)
    expect(tiles('covers')).not.toContain('cover.garage_tor')
    expect(tiles('covers')).not.toContain('cover.wohnzimmer_dachfenster')
    expect(tiles('covers')).toContain('cover.wohnzimmer_rollo')
    expect(tiles('security')).toEqual(expect.arrayContaining(['cover.garage_tor', 'cover.wohnzimmer_dachfenster', 'binary_sensor.garage_rauch']))
  })

  it('Home has the now playing bar and passes hide options to the status bar, which shows the people', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', hide_domains: ['person'] }, createHass(true))
    const home = cards(views[0]!)
    expect(home.find(c => c.type === 'custom:ad-now-playing')).toBeDefined()
    expect(home.find(c => c.type === 'custom:ad-status-bar')).toMatchObject({ hide_domains: ['person'] })
  })

  it('puts weather beside inside and power, and now playing beside the scenes', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    const rows = (views[0]!.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards).filter(c => c.type === 'custom:ad-row')
    expect(rows.map(r => [r.cards.map((c: Record<string, unknown>) => c.type), r.widths, r.align])).toEqual([
      [['custom:ad-weather', 'custom:ad-house-info'], [2, 1], undefined],
      [['custom:ad-now-playing', 'custom:ad-scenes'], undefined, 'center'],
      [['custom:ad-school', 'custom:ad-school', 'custom:ad-school'], undefined, undefined],
    ])
    // Without scenes the row keeps the good-night and leaving buttons; without those too, now playing stands alone
    const top = async (config: Record<string, unknown>) => ((await generateDashboard({ type: 'custom:harmony-strategy', hide_domains: ['scene'], ...config }, createHass(true)))
      .views[0]!.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards)
    const night = (await top({})).find(c => c.type === 'custom:ad-row' && c.cards[1]?.type === 'custom:ad-scenes')
    expect(night?.cards[1]).toMatchObject({ entities: [], good_night: {} })
    expect((await top({ good_night: false, leave_home: false })).some(c => c.type === 'custom:ad-now-playing')).toBe(true)
  })
})

describe('energy, maintenance, cameras and lists', () => {
  const cards = (view: Record<string, unknown>) => (view.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards).flatMap(unpack)

  it('adds energy and maintenance pages, energy in the nav and both linked from Home', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    expect(views.map(v => v.path)).toEqual(expect.arrayContaining(['energy', 'maintenance']))
    const home = cards(views[0]!)
    expect(home.find(c => c.type === 'custom:ad-nav-bar')!.items.map((i: any) => i.path)).toContain('energy')
    expect(home.find(c => c.type === 'custom:ad-status-bar')!.links).toMatchObject({ battery: 'maintenance', unavailable: 'maintenance' })
    expect(home.find(c => c.type === 'custom:ad-house-info')!.links).toMatchObject({ energy: 'energy', climate: 'climate' })
  })

  it("puts the heating plans on the climate page, a room's plan also on its room card", async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    const climate = cards(views.find(v => v.path === 'climate')!)
    expect(climate.find(c => c.type === 'custom:ad-schedules')!.entities)
      .toEqual(expect.arrayContaining(['schedule.heizplan_wohnbereich', 'schedule.heizplan_bader', 'schedule.heizplan_boost_morgen']))
    const rooms = climate.find(c => c.type === 'custom:ad-climate-rooms')!.groups.flatMap((g: any) => g.rooms)
    expect(rooms.find((r: any) => r.area === 'bad')!.schedules).toEqual(['schedule.heizplan_bader'])
    expect(rooms.find((r: any) => r.area === 'schlafzimmer')!.schedules).toBeUndefined()
    const hidden = await generateDashboard({ type: 'custom:harmony-strategy', hide_domains: ['schedule'] }, createHass(true))
    expect(cards(hidden.views.find(v => v.path === 'climate')!).some(c => c.type === 'custom:ad-schedules')).toBe(false)
  })

  it('takes gas and water from the energy settings, for Home and the energy page', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    const meters = [
      { kind: 'gas', meters: ['sensor.gaszahler_verbrauch'], rates: ['sensor.gaszahler_durchfluss'], price: 0.9 },
      { kind: 'water', meters: ['sensor.wasserzahler_verbrauch'], rates: ['sensor.wasserzahler_durchfluss'] },
    ]
    expect(cards(views[0]!).find(c => c.type === 'custom:ad-house-info')!.meters).toEqual(meters)
    expect(cards(views.find(v => v.path === 'energy')!).find(c => c.type === 'custom:ad-meters')!.meters).toEqual(meters)
  })

  it('energy shows each room with a history of all its power sensors', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    const energy = cards(views.find(v => v.path === 'energy')!)
    const graphs = energy.filter(c => c.type === 'custom:ad-history').flatMap(c => c.entities)
    expect(graphs).toContain('sensor.kuche_backofen')
    expect(graphs).toContain('sensor.wohnzimmer_tv_leistung')
    // More sensors, longer legend, taller graph
    const rows = energy.filter(c => c.type === 'custom:ad-history').map(c => [c.entities.length, c.grid_options.rows])
    expect(rows).toContainEqual([2, 5])
    expect(rows).toContainEqual([1, 5])
    expect(energy.filter(c => c.type === 'custom:ad-power' && c.variant === 'room').map(c => c.areas[0]))
      .toEqual(expect.arrayContaining(['kuche', 'wohnzimmer', 'buro_keller']))
    // The rooms sit beside an index with their watts; each graph stays folded until opened
    const index = (views.find(v => v.path === 'energy')!.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards).find(c => c.type === 'custom:ad-room-index')!
    expect(index.badge).toBe('power')
    const kuche = index.groups.flatMap((g: any) => g.rooms).find((r: any) => r.id === 'kuche')
    expect(kuche.cards.map((c: any) => c.type)).toEqual(['custom:ad-power'])
    expect(kuche.fold.map((c: any) => c.type)).toEqual(['custom:ad-history'])
    expect(kuche.badge).toContain('sensor.kuche_backofen')
  })

  it('outdoor areas leave the indoor average; updates are for admins only', async () => {
    const admin = await generateDashboard({ type: 'custom:harmony-strategy', outdoor_areas: ['garten'], hide_domains: ['weather'] }, createHass(true))
    const info = cards(admin.views[0]!).find(c => c.type === 'custom:ad-house-info')!
    expect(info.outdoor).toEqual(['garten'])
    expect(info.areas).not.toContain('garten')
    expect(cards(admin.views.find(v => v.path === 'maintenance')!).map(c => c.source)).toContain('updates')
    const hass = createHass(true)
    hass.user = { id: 'x', name: 'Gast', is_admin: false }
    const guest = await generateDashboard({ type: 'custom:harmony-strategy' }, hass)
    expect(cards(guest.views.find(v => v.path === 'maintenance')!).map(c => c.source)).not.toContain('updates')
  })

  it('cameras get their own page in the nav; to-do lists stay on Home; hide_pages removes the new pages', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    const home = cards(views[0]!)
    expect(home.find(c => c.type === 'picture-entity')).toBeUndefined()
    expect(home.find(c => c.type === 'custom:ad-nav-bar')!.items.map((i: any) => i.path)).toContain('cameras')
    const page = cards(views.find(v => v.path === 'cameras')!)
    const camerasCard = page.find(c => c.type === 'custom:ad-cameras')!
    expect(camerasCard.cameras.map((c: { name: string }) => c.name)).toEqual(['Haustür', 'Terrasse', 'Einfahrt', 'Esszimmer', 'Flur'])
    expect(page.find(c => c.type === 'picture-entity')).toBeUndefined()
    // On the room page the doorbell is one camera, with its device's name
    const door = cards(views.find(v => v.path === 'area-eingangstur')!).filter(c => c.type === 'picture-entity')
    expect(door).toHaveLength(1)
    expect(door[0]).toMatchObject({ entity: 'camera.haustur_standardauflosung' })
    const hass = createHass(true)
    const ruled = await generateDashboard({ type: 'custom:harmony-strategy', users: { [hass.user!.id]: { hide_pages: ['energy', 'maintenance', 'cameras'] } } }, hass)
    expect(ruled.views.map(v => v.path)).not.toContain('cameras')
    expect(ruled.views.map(v => v.path)).not.toContain('energy')
    expect(ruled.views.map(v => v.path)).not.toContain('maintenance')
  })
})

describe('primary color', () => {
  it('reaches every card, and an invalid value is ignored', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', primary_color: '#0ea5e9' }, createHass(true))
    const all = views.flatMap(v => (v.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards).flatMap(unpack)).filter(c => String(c.type).startsWith('custom:'))
    expect(all.every(c => c.primary_color === '#0ea5e9')).toBe(true)
    const bad = await generateDashboard({ type: 'custom:harmony-strategy', primary_color: 'blau' }, createHass(true))
    expect(JSON.stringify(bad.views)).not.toContain('primary_color')
    expect(bad.views[0]!.background).toBeUndefined()
    expect(views.every(v => String(v.background).startsWith('light-dark('))).toBe(true)
    const dark = await generateDashboard({ type: 'custom:harmony-strategy', primary_color: '#0ea5e9', theme: 'dark' }, createHass(true))
    expect(dark.views[0]!.background).toMatch(/^rgb\(/)
  })

  it('gives glass a lit backdrop, with or without an accent', async () => {
    const plain = await generateDashboard({ type: 'custom:harmony-strategy', glass: true, theme: 'dark' }, createHass(true))
    expect(plain.views[0]!.background).toMatch(/^radial-gradient\(.*#0f172a$/)
    const tinted = await generateDashboard({ type: 'custom:harmony-strategy', glass: true, primary_color: '#0ea5e9' }, createHass(true))
    expect(tinted.views.every(v => /^radial-gradient\(.*light-dark\(/.test(String(v.background)))).toBe(true)
  })

  it('hands a background image to HA in its own format, also instead of the glass light', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', glass: true, theme: 'dark', background_image: ' media-source://image_upload/abc ' }, createHass(true))
    expect(views.every(v => JSON.stringify(v.background) === JSON.stringify({
      image: 'media-source://image_upload/abc', opacity: 55, size: 'cover', alignment: 'center', repeat: 'no-repeat', attachment: 'fixed',
    }))).toBe(true)
    const auto = await generateDashboard({ type: 'custom:harmony-strategy', background_image: '/local/garten.jpg' }, createHass(true))
    expect(auto.views[0]!.background).toMatchObject({ image: '/local/garten.jpg', opacity: 60 })
    const blank = await generateDashboard({ type: 'custom:harmony-strategy', background_image: '  ' }, createHass(true))
    expect(blank.views[0]!.background).toBeUndefined()
  })

  it("gives a room's page its own picture, the other pages keep the dashboard's", async () => {
    const { views } = await generateDashboard({
      type: 'custom:harmony-strategy', theme: 'dark', background_image: '/local/garten.jpg',
      rooms: { kuche: { background_image: ' media-source://image_upload/kueche ' }, wohnzimmer: { background_image: ' ' } },
    }, createHass(true))
    const bg = (path: string) => (views.find(v => v.path === path)!.background as { image?: string }).image
    expect(bg('area-kuche')).toBe('media-source://image_upload/kueche')
    expect(bg('area-wohnzimmer')).toBe('/local/garten.jpg')
    expect(bg('home')).toBe('/local/garten.jpg')
    // Without a dashboard picture only that room gets one
    const alone = await generateDashboard({ type: 'custom:harmony-strategy', rooms: { kuche: { background_image: '/local/kueche.jpg' } } }, createHass(true))
    expect(alone.views.find(v => v.path === 'area-kuche')!.background).toMatchObject({ image: '/local/kueche.jpg', opacity: 60 })
    expect(alone.views.find(v => v.path === 'home')!.background).toBeUndefined()
  })

  it("gives a page its own picture, the other pages keep the dashboard's", async () => {
    const { views } = await generateDashboard({
      type: 'custom:harmony-strategy', background_image: '/local/garten.jpg',
      pages: { music: { background_image: ' /local/konzert.jpg ' }, climate: { background_image: '/local/winter.jpg' }, lights: { background_image: ' ' } },
    }, createHass(true))
    const bg = (path: string) => (views.find(v => v.path === path)?.background as { image?: string } | undefined)?.image
    expect(bg('music')).toBe('/local/konzert.jpg')
    expect(bg('climate')).toBe('/local/winter.jpg')
    expect(bg('lights')).toBe('/local/garten.jpg')
    expect(bg('home')).toBe('/local/garten.jpg')
  })
})

describe('room settings, own cards and energy settings', () => {
  const cards = (view: Record<string, unknown>) => (view.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards).flatMap(unpack)

  it('applies hidden groups, order and own cards on the room page', async () => {
    const config = {
      type: 'custom:harmony-strategy',
      hide_entities: ['light.wohnzimmer_stehlampe'],
      rooms: {
        wohnzimmer: {
          hide_groups: ['sensor' as const],
          group_order: ['media' as const],
          cards: { top: [{ type: 'markdown', content: 'oben' }], light: [{ type: 'markdown', content: 'licht' }], bottom: [{ type: 'markdown', content: 'unten' }] },
        },
      },
    }
    const { views } = await generateDashboard(config, createHass(true))
    const room = views.find(v => v.path === 'area-wohnzimmer')!
    const sections = room.sections as { cards: Record<string, any>[] }[]
    const flat = cards(room)
    expect(sections[1]!.cards[0]).toMatchObject({ content: 'oben' })
    expect(sections.at(-2)!.cards[0]).toMatchObject({ content: 'unten' })
    const headings = flat.filter(c => c.type === 'custom:ad-group-heading').map(c => c.title)
    expect(headings[0]).toBe('Medien')
    expect(headings).not.toContain('Sensoren')
    const lightSection = sections.find(s => s.cards[0]?.title === 'Licht')!
    expect(lightSection.cards.at(-1)).toMatchObject({ content: 'licht' })
    expect(flat.map(c => c.entity)).not.toContain('light.wohnzimmer_stehlampe')
    // Hidden everywhere, not only in the room
    expect(cards(views.find(v => v.path === 'lights')!).map(c => c.entity)).not.toContain('light.wohnzimmer_stehlampe')
    expect(cards(views[0]!).find(c => c.type === 'custom:ad-room-card')).toMatchObject({ hide_entities: ['light.wohnzimmer_stehlampe'] })
  })

  it('passes the energy settings to the house cards', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    const sources = { grid: ['sensor.netz_leistung'], solar: ['sensor.pv_leistung'] }
    expect(cards(views[0]!).find(c => c.type === 'custom:ad-house-info')!.power_sources).toEqual(sources)
    expect(cards(views.find(v => v.path === 'energy')!).find(c => c.variant === 'house')!.power_sources).toEqual(sources)
  })

  it('without access to the energy settings the rooms still count', async () => {
    const hass = createHass(true)
    hass.callWS = async () => { throw new Error('unauthorized') }
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, hass)
    expect(views.map(v => v.path)).toContain('energy')
    expect(cards(views[0]!).find(c => c.type === 'custom:ad-house-info')!.power_sources).toBeUndefined()
  })

  it('ha_colors: false reaches the nav bar', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', primary_color: '#14b8a6', ha_colors: false }, createHass(true))
    expect(cards(views[0]!).find(c => c.type === 'custom:ad-nav-bar')).toMatchObject({ ha_colors: false })
  })

  it('gives the nav bar the shown rooms for the quick search, and search: false takes it away', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', areas: ['wohnzimmer', 'kuche'], hide_domains: ['camera'] }, createHass(true))
    const search = cards(views[0]!).find(c => c.type === 'custom:ad-nav-bar')!.search
    expect(search.rooms.map((r: any) => r.id).sort()).toEqual(['kuche', 'wohnzimmer'])
    expect(search.areas.sort()).toEqual(['kuche', 'wohnzimmer'])
    expect(search.hide).toMatchObject({ domains: ['camera'] })
    const off = await generateDashboard({ type: 'custom:harmony-strategy', search: false }, createHass(true))
    expect(cards(off.views[0]!).find(c => c.type === 'custom:ad-nav-bar')!.search).toBeUndefined()
  })
})

describe('hand-written YAML', () => {
  it('hide_areas as a single name hides exactly that room', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', hide_areas: 'bad' as unknown as string[] }, createHass(true))
    const paths = views.map(v => v.path)
    expect(paths).not.toContain('area-bad')
    expect(paths).toContain('area-garage')
  })
})

describe('to-do lists', () => {
  const generate = (config: Record<string, unknown>, hass = createHass(true)) => generateDashboard({ type: 'custom:harmony-strategy', ...config }, hass)
  const listsCard = async (config: Record<string, unknown>, hass?: ReturnType<typeof createHass>) => {
    const page = (await generate(config, hass)).views.find(v => v.path === 'lists')
    return page && (page.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards).find(c => c.type === 'custom:ad-lists')
  }

  it('get their own page in the nav and leave the home page', async () => {
    const { views } = await generate({})
    const home = (views[0]!.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards)
    expect(JSON.stringify(home)).not.toContain('todo')
    expect(home.find(c => c.type === 'custom:ad-nav-bar')!.items.map((i: any) => i.path)).toContain('lists')
    expect(views.find(v => v.path === 'lists')!.subview).toBe(true)
    // Without a pick the card finds the lists itself, so new ones show at once
    expect(await listsCard({ hide_labels: ['technik'] })).toMatchObject({ hide_labels: ['technik'] })
    expect((await listsCard({}))!.entities).toBeUndefined()
  })

  it('todo_lists picks lists, hide_domains todo or hide_pages drops the page', async () => {
    expect((await listsCard({ todo_lists: ['todo.werkstatt'] }))!.entities).toEqual(['todo.werkstatt'])
    expect(await listsCard({ hide_domains: ['todo'], todo_lists: ['todo.werkstatt'] })).toBeUndefined()
    const hass = createHass(true)
    expect(await listsCard({ users: { [hass.user!.id]: { hide_pages: ['lists'] } } }, hass)).toBeUndefined()
  })

  it('belong to the household, so a room filter keeps them', async () => {
    expect(await listsCard({ areas: ['wohnzimmer'] })).toBeDefined()
  })

  it('without any list only admins get the page, to add the first one', async () => {
    const empty = () => {
      const hass = createHass(true)
      for (const id of Object.keys(hass.states).filter(id => id.startsWith('todo.'))) delete hass.states[id]
      return hass
    }
    expect(await listsCard({}, empty())).toBeDefined()
    const guest = empty()
    guest.user = { id: 'g', name: 'Gast', is_admin: false }
    expect(await listsCard({}, guest)).toBeUndefined()
  })
})

describe('appliances and TVs', () => {
  const cardsOf = (view: Record<string, unknown>) => (view.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards).flatMap(unpack)

  it('gives each room its appliance cards and takes their read-outs out of the groups', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    const kitchen = cardsOf(views.find(v => v.path === 'area-kuche')!)
    expect(kitchen.filter(c => c.type === 'custom:ad-appliance').map(c => c.appliance.name)).toEqual(['Geschirrspüler'])
    const tiles = kitchen.filter(c => c.type === 'custom:ad-tile').map(c => c.entity)
    expect(tiles.some(id => id.startsWith('sensor.geschirrspuler') || id.startsWith('select.geschirrspuler'))).toBe(false)
    // Its switches and buttons move into the card's settings window
    expect(tiles.some(id => id.includes('geschirrspuler'))).toBe(false)
    const [dishwasher] = kitchen.filter(c => c.type === 'custom:ad-appliance')
    expect(dishwasher!.area_name).toBe('Küche')
    expect(dishwasher!.settings.device).toBe('dev-geschirrspuler')
    expect(dishwasher!.settings.entities).toEqual(expect.arrayContaining([
      'switch.geschirrspuler_intensivzone', 'switch.geschirrspuler_kindersicherung', 'button.geschirrspuler_programm_stoppen',
    ]))
  })

  it('opens the washer buttons from its card, and leaves a plug-only dryer to its socket', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', appliances: [{ status: 'sensor.trockner_leistung', name: 'Trockner' }] }, createHass(true))
    const cellar = cardsOf(views.find(v => v.path === 'area-waschkeller')!)
    const byName = (name: string) => cellar.find(c => c.type === 'custom:ad-appliance' && c.appliance.name === name)!
    expect(byName('Waschmaschine').settings.entities).toEqual(expect.arrayContaining(['button.waschmaschine_zyklus_anhalten', 'button.waschmaschine_zyklus_fortsetzen']))
    expect(byName('Trockner').settings).toBeUndefined()
    const tiles = cellar.filter(c => c.type === 'custom:ad-tile').map(c => c.entity)
    expect(tiles.some(id => id.startsWith('button.waschmaschine'))).toBe(false)
  })

  it('lists every appliance on Home, each showing only while it is busy', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', appliances: [{ status: 'sensor.trockner_leistung', name: 'Trockner' }] }, createHass(true))
    const home = cardsOf(views[0]!).filter(c => c.type === 'custom:ad-appliance')
    expect(home.map(c => [c.appliance.name, c.only_active])).toEqual([['Geschirrspüler', true], ['Trockner', true], ['Waschmaschine', true]])
  })

  it('shows one TV card per set and leaves both players off the room page', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    const living = cardsOf(views.find(v => v.path === 'area-wohnzimmer')!)
    expect(living.filter(c => c.type === 'custom:ad-tv').map(c => c.tv.entity)).toEqual(['media_player.tv_wohnzimmer'])
    expect(living.filter(c => c.type === 'custom:ad-tile').map(c => c.entity).filter(id => id.includes('tv_wohnzimmer'))).toEqual([])
  })

  it('puts the TV first in the media of its room, and gives a room with only a TV a media group for it', async () => {
    const sectionsOf = (view: Record<string, any>) => view.sections as { cards: Record<string, any>[] }[]
    const hass = createHass(true)
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, hass)
    const media = sectionsOf(views.find(v => v.path === 'area-wohnzimmer')!).find(s => s.cards[0]?.title === 'Medien')!
    expect(media.cards[1]).toMatchObject({ type: 'custom:ad-tv' })
    expect(media.cards.slice(2).every(c => c.type === 'custom:ad-tile')).toBe(true)
    // Without the speakers, the TV still sits under its heading
    const only = await generateDashboard({ type: 'custom:harmony-strategy', hide_entities: Object.keys(hass.states).filter(id => id.startsWith('media_player.') && !id.startsWith('media_player.tv_')) }, hass)
    const alone = sectionsOf(only.views.find(v => v.path === 'area-wohnzimmer')!).find(s => s.cards.some(c => c.type === 'custom:ad-tv'))!
    expect(alone.cards.map(c => c.type)).toEqual(['custom:ad-group-heading', 'custom:ad-tv'])
    expect(alone.cards[0]).toMatchObject({ title: 'Medien' })
  })
})

describe('calendar page', () => {
  const cardsOf = (view: Record<string, unknown>) => (view.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards)

  it('collects every calendar on its own page in the nav', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    const page = views.find(v => v.path === 'calendar')!
    expect(cardsOf(page).find(c => c.type === 'custom:ad-calendar')!.entities).toEqual(expect.arrayContaining(['calendar.familie', 'calendar.abfall', 'calendar.feiertage', 'calendar.dhl_zustellungen', 'calendar.parcel_aggregator_deliveries']))
    expect(cardsOf(views[0]!).find(c => c.type === 'custom:ad-nav-bar')!.items.map((i: { path: string }) => i.path)).toContain('calendar')
  })

  it('gives each pupil a school card on Home and in their room, and keeps the timetables off the calendar page', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))
    const home = cardsOf(views[0]!)
    const row = home.find(c => c.type === 'custom:ad-row' && c.cards.some((k: { type: string }) => k.type === 'custom:ad-school'))!
    expect(row.cards.map((c: { school: { name: string }; path: string }) => [c.school.name, c.path])).toEqual([['Leni', 'area-kinderzimmer'], ['Mia', 'area-kinderzimmer'], ['Tom', 'area-kinderzimmer']])
    expect(home.find(c => c.type === 'custom:ad-status-bar')!.schools.map((s: { name: string }) => s.name)).toEqual(['Leni', 'Mia', 'Tom'])
    const room = cardsOf(views.find(v => v.path === 'area-kinderzimmer')!)
    expect(room.filter(c => c.type === 'custom:ad-school').map(c => [c.school.name, c.full])).toEqual([['Leni', true], ['Mia', true], ['Tom', true]])
    // Under a heading like the room's other sections
    const sections = views.find(v => v.path === 'area-kinderzimmer')!.sections as { cards: Record<string, any>[] }[]
    expect(sections.filter(s => s.cards.some(c => c.type === 'custom:ad-school')).map(s => s.cards[0]!.title)).toEqual(['Stundenplan', 'Stundenplan', 'Stundenplan'])
    // The sensors are in the card, not tiles of their own
    expect(room.some(c => c.type === 'custom:ad-tile' && String(c.entity).includes('stunde'))).toBe(false)
    const calendar = cardsOf(views.find(v => v.path === 'calendar')!).find(c => c.type === 'custom:ad-calendar')!
    expect(calendar.entities).not.toContain('calendar.leni_stundenplan')
  })

  it('hides status chips for everyone, and more for one user', async () => {
    const hass = createHass(true)
    const bar = (views: Record<string, unknown>[], path = 'home') => cardsOf(views.find(v => v.path === path)!).find(c => c.type === 'custom:ad-status-bar')!
    const all = await generateDashboard({ type: 'custom:harmony-strategy', hide_chips: ['unavailable'] }, hass)
    expect(bar(all.views).hide_chips).toEqual(['unavailable'])
    expect(bar(all.views, 'area-kuche').hide_chips).toEqual(['unavailable'])
    const ruled = await generateDashboard({ type: 'custom:harmony-strategy', hide_chips: 'unavailable', users: { [hass.user!.id]: { hide_chips: ['battery', 'school'] } } } as never, hass)
    expect(bar(ruled.views).hide_chips).toEqual(['unavailable', 'battery', 'school'])
    expect(bar(ruled.views).schools).toBeUndefined()
    expect(bar((await generateDashboard({ type: 'custom:harmony-strategy' }, hass)).views).hide_chips).toBeUndefined()
  })

  it('leaves the school cards or chips off Home when switched off, the room keeps its card', async () => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', school_home: false, school_chips: false }, createHass(true))
    const home = cardsOf(views[0]!)
    expect(home.some(c => c.type === 'custom:ad-school' || (c.type === 'custom:ad-row' && c.cards.some((k: { type: string }) => k.type === 'custom:ad-school')))).toBe(false)
    expect(home.find(c => c.type === 'custom:ad-status-bar')!.schools).toBeUndefined()
    expect(cardsOf(views.find(v => v.path === 'area-kinderzimmer')!).filter(c => c.type === 'custom:ad-school')).toHaveLength(3)
  })

  it('takes the picked calendars, and drops the page with hide_domains or a user rule', async () => {
    const picked = await generateDashboard({ type: 'custom:harmony-strategy', calendars: ['calendar.abfall'] }, createHass(true))
    expect(cardsOf(picked.views.find(v => v.path === 'calendar')!).find(c => c.type === 'custom:ad-calendar')!.entities).toEqual(['calendar.abfall'])
    const hidden = await generateDashboard({ type: 'custom:harmony-strategy', hide_domains: ['calendar'] }, createHass(true))
    expect(hidden.views.map(v => v.path)).not.toContain('calendar')
    const hass = createHass(true)
    const ruled = await generateDashboard({ type: 'custom:harmony-strategy', users: { [hass.user!.id]: { hide_pages: ['calendar'] } } }, hass)
    expect(ruled.views.map(v => v.path)).not.toContain('calendar')
  })

  it('lets the calendar card change events unless calendar_edit is false', async () => {
    const card = async (extra = {}) => cardsOf((await generateDashboard({ type: 'custom:harmony-strategy', ...extra }, createHass(true))).views.find(v => v.path === 'calendar')!).find(c => c.type === 'custom:ad-calendar')!
    expect((await card()).edit).toBeUndefined()
    expect((await card({ calendar_edit: false })).edit).toBe(false)
  })
})

describe('face', () => {
  const navFace = async (config: Record<string, unknown>, hass = createHass(true)) => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', ...config }, hass)
    const nav = (views[0]!.sections as { cards: Record<string, any>[] }[]).flatMap(s => s.cards).find(c => c.type === 'custom:ad-nav-bar')!
    return nav.face
  }

  it('is off unless asked for', async () => {
    expect(await navFace({})).toBeUndefined()
  })

  it('comes with the nav bar on every page, with the weather and the calendars', async () => {
    const face = await navFace({ face: {}, background_image: '/local/garten.jpg' })
    expect(face).toMatchObject({ after: 120, style: 'clock', image: '/local/garten.jpg' })
    expect(face.weather).toMatch(/^weather\./)
    expect(face.calendars.length).toBeGreaterThan(0)
    expect(await navFace({ face: { after: 0, style: 'photo' } })).toMatchObject({ after: 0, style: 'photo' })
  })

  it('hands an album to the photo face, shuffled every 30 s unless told otherwise', async () => {
    const album = 'media-source://immich/u1|albums|a1'
    expect(await navFace({ face: { style: 'photo', album: ` ${album} ` } })).toMatchObject({ album, interval: 30, shuffle: true })
    expect(await navFace({ face: { style: 'photo', album, interval: 2, shuffle: false } })).toMatchObject({ interval: 5, shuffle: false })
    const without = await navFace({ face: { style: 'photo', album: ' ' } })
    expect(without).not.toHaveProperty('album')
    expect(without).not.toHaveProperty('interval')
  })

  it('a user gets their own face, or none', async () => {
    const hass = createHass(true)
    const id = hass.user!.id
    expect(await navFace({ users: { [id]: { face: { style: 'analog', after: 30 } } } }, hass)).toMatchObject({ style: 'analog', after: 30 })
    expect(await navFace({ face: { style: 'calendar' }, users: { [id]: { face: { after: 60 } } } }, hass)).toMatchObject({ style: 'calendar', after: 60 })
    expect(await navFace({ face: { style: 'calendar' }, users: { [id]: { face: false } } }, hass)).toBeUndefined()
  })

  it('knows the appliances, so it can show what runs', async () => {
    const face = await navFace({ face: {} })
    expect(face.appliances.map((a: { kind: string }) => a.kind)).toContain('dishwasher')
    expect(await navFace({ face: {}, hide_domains: ['appliance'] })).not.toHaveProperty('appliances')
  })
})

describe('cameras', () => {
  const hass = createHass(true)
  const cams = findCameras(hass, Object.values(hass.states).filter(e => e.entity_id.startsWith('camera.')))
  const door = cams.find(c => c.name === 'Haustür')!

  it('one camera per device, the sub stream rather than the main stream or the snapshots', () => {
    expect(cams.filter(c => c.entity.startsWith('camera.haustur'))).toHaveLength(1)
    expect(door.entity).toBe('camera.haustur_standardauflosung')
    expect(door.area).toBe('eingangstur')
  })

  it('knows what each sensor of the device detects, and leaves out the sleep state', () => {
    expect(Object.fromEntries(door.detections!.map(d => [d.entity, d.kind]))).toEqual({
      'binary_sensor.haustur_person': 'person', 'binary_sensor.haustur_paket': 'package',
      'binary_sensor.haustur_besucher': 'visitor', 'binary_sensor.haustur_bewegung': 'motion',
      'input_text.gesicht_haustur': 'face',
    })
    expect(cams.find(c => c.name === 'Esszimmer')!.detections).toBeUndefined()
  })

  it('reads a sensor without the device name, so a doorbell called Türklingel does not ring on motion', () => {
    const sensor = (id: string, name: string, device_class?: string) => ({ entity_id: id, state: 'off', attributes: { friendly_name: name, ...(device_class ? { device_class } : {}) } }) as any
    const names = ['Türklingel', 'Doorbell']
    expect(detectionKind(sensor('binary_sensor.front_door_bewegung_2', 'Türklingel Bewegung', 'motion'), names)).toBe('motion')
    expect(detectionKind(sensor('binary_sensor.front_door_person_2', 'Türklingel Person'), names)).toBe('person')
    expect(detectionKind(sensor('binary_sensor.turklingel_tier', 'Türklingel Tier'), names)).toBe('animal')
    expect(detectionKind(sensor('binary_sensor.front_door_besucher_2', 'Türklingel Besucher'), names)).toBe('visitor')
    expect(detectionKind(sensor('binary_sensor.eingangstur_doorbell_manipulation', 'Türklingel Manipulation', 'tamper'), names)).toBeUndefined()
  })

  it('takes the floodlight of the camera and the lights of its room', () => {
    expect(door.lights).toEqual(['light.haustur'])
    expect(cams.find(c => c.name === 'Terrasse')!.lights).toEqual(['light.terrasse_flutlicht'])
  })

  it('counts each switch to on once, and drops motion beside a detection that tells more', () => {
    const since = Date.UTC(2026, 10, 8)
    const at = (min: number) => since / 1000 + min * 60
    const history = {
      'binary_sensor.haustur_bewegung': [{ s: 'off', lu: at(0) }, { s: 'on', lu: at(600) }, { s: 'off', lu: at(601) }, { s: 'on', lu: at(700) }, { s: 'off', lu: at(701) }],
      'binary_sensor.haustur_paket': [{ s: 'off', lu: at(0) }, { s: 'on', lu: at(600.5) }, { s: 'off', lu: at(602) }],
      'binary_sensor.haustur_person': [{ s: 'on', lu: at(0) }, { s: 'off', lu: at(10) }, { s: 'on', lu: at(800) }, { s: 'off', lu: at(800.5) }, { s: 'on', lu: at(801) }],
    }
    const found = detectionsFrom(history, [door], since)
    expect(found.map(d => [d.kind, (d.at / 1000 - since / 1000) / 60])).toEqual([['person', 800], ['motion', 700], ['package', 600.5]])
  })

  it('takes the face helper of the camera\'s room, a text called Gesicht or Face, but no surface temperature', () => {
    const e = (entity_id: string, friendly_name: string) => ({ entity_id, state: '', attributes: { friendly_name } }) as any
    expect(isFaceEntity(e('input_text.gesicht_buro_keller', 'Gesicht Büro Keller'))).toBe(true)
    expect(isFaceEntity(e('sensor.double_take_face', 'Face'))).toBe(true)
    expect(isFaceEntity(e('sensor.surface_temperature', 'Surface Temperature'))).toBe(false)
    expect(isFaceEntity(e('binary_sensor.gesicht', 'Gesicht'))).toBe(false)
  })

  it('names who the face recognition saw, in place of the person detection beside it, each time a name is written', () => {
    const since = Date.UTC(2026, 10, 8)
    const at = (min: number) => since / 1000 + min * 60
    const history = {
      'binary_sensor.haustur_person': [{ s: 'off', lu: at(0) }, { s: 'on', lu: at(500) }, { s: 'off', lu: at(501) }, { s: 'on', lu: at(900) }, { s: 'off', lu: at(901) }],
      // Emptied before each recognition, so Tom at 500 and at 600 are two visits; at 900 no one was known
      'input_text.gesicht_haustur': [{ s: 'Leni', lu: at(0) }, { s: '', lu: at(500.05) }, { s: 'Tom', lu: at(500.1) },
        { s: '', lu: at(600) }, { s: 'Tom', lu: at(600.1) }, { s: 'unavailable', lu: at(700) }],
    }
    const found = detectionsFrom(history, [door], since)
    expect(found.map(d => [d.kind, d.name, Math.round((d.at / 1000 - since / 1000) / 60)])).toEqual([
      ['person', undefined, 900], ['face', 'Tom', 600], ['face', 'Tom', 500],
    ])
  })
})

describe('kiosk mode', () => {
  it('hands the kiosk-mode options on to the generated dashboard', async () => {
    const kiosk_mode = { user_settings: [{ users: ['tv'], kiosk: true }] }
    expect((await generateDashboard({ type: 'custom:harmony-strategy', kiosk_mode }, createHass(true)) as any).kiosk_mode).toEqual(kiosk_mode)
    expect('kiosk_mode' in await generateDashboard({ type: 'custom:harmony-strategy' }, createHass(true))).toBe(false)
  })

  it('keeps the options when the editor saves', () => {
    expect(cleanConfig({ type: 'custom:harmony-strategy', kiosk_mode: { hide_header: true } }).kiosk_mode).toEqual({ hide_header: true })
  })
})

describe('own cards on pages', () => {
  const md = (content: string) => ({ type: 'markdown', content })
  const sectionsOf = async (config: Record<string, unknown>, path: string) => {
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', ...config }, createHass(true))
    return (views.find(v => v.path === path) as any).sections.map((s: any) => s.cards.map((c: any) => c.content ?? c.type))
  }

  it('puts them below the header and before the nav bar', async () => {
    const pages = { maintenance: { cards: { top: [md('oben')], bottom: [md('unten')] } }, home: { cards: { top: [md('home')] } } }
    const maintenance = await sectionsOf({ pages }, 'maintenance')
    expect(maintenance[0]).toEqual(['custom:ad-header'])
    expect(maintenance[1]).toEqual(['oben'])
    expect(maintenance.at(-2)).toEqual(['unten'])
    expect(maintenance.at(-1)).toEqual(['custom:ad-nav-bar'])
    expect((await sectionsOf({ pages }, 'home'))[1]).toEqual(['home'])
  })

  it('keeps the header first when the nav bar is at the top', async () => {
    const pages = { lights: { cards: { top: [md('oben')], bottom: [md('unten')] } } }
    const lights = await sectionsOf({ pages, nav_position: 'top' }, 'lights')
    expect(lights[0]).toEqual(['custom:ad-nav-bar'])
    expect(lights[1][0]).toBe('custom:ad-header')
    expect(lights[2]).toEqual(['oben'])
    expect(lights.at(-1)).toEqual(['unten'])
  })

  it('drops empty pages when the editor saves', () => {
    expect(cleanConfig({ type: 'custom:harmony-strategy', pages: { home: { cards: { top: [] } }, lights: { cards: { bottom: [md('x')], top: [] } } } }).pages)
      .toEqual({ lights: { cards: { bottom: [md('x')] } } })
  })
})

describe('own cards side by side', () => {
  const full = { columns: 'full' }
  it('gives every card a section of its own, two columns wide on pages', () => {
    expect(ownSections([{ type: 'a' }, { type: 'b', column_span: 4 }], 2)).toEqual([
      { type: 'grid', column_span: 2, cards: [{ type: 'a', grid_options: full }] },
      { type: 'grid', column_span: 4, cards: [{ type: 'b', grid_options: full }] },
    ])
  })

  it('keeps the default width on room pages and caps column_span', () => {
    expect(ownSections([{ type: 'a' }, { type: 'b', column_span: 9, grid_options: { columns: 6 } }])).toEqual([
      { type: 'grid', cards: [{ type: 'a', grid_options: full }] },
      { type: 'grid', column_span: 4, cards: [{ type: 'b', grid_options: { columns: 6 } }] },
    ])
  })

  it('gives a horizontal stack the whole width unless it says otherwise', () => {
    expect(ownSections([{ type: 'horizontal-stack', cards: [] }, { type: 'horizontal-stack', cards: [], column_span: 2 }], 2).map(s => s.column_span)).toEqual([4, 2])
    expect(ownSections([{ type: 'horizontal-stack', cards: [] }])[0]!.column_span).toBe(4)
  })

  it('puts several cards next to each other below the header', async () => {
    const pages = { maintenance: { cards: { top: [{ type: 'gauge' }, { type: 'markdown', content: 'x' }] } } }
    const { views } = await generateDashboard({ type: 'custom:harmony-strategy', pages } as any, createHass(true))
    const sections = (views.find(v => v.path === 'maintenance') as any).sections
    expect(sections.slice(1, 3)).toEqual([
      { type: 'grid', column_span: 2, cards: [{ type: 'gauge', grid_options: full }] },
      { type: 'grid', column_span: 2, cards: [{ type: 'markdown', content: 'x', grid_options: full }] },
    ])
  })
})
