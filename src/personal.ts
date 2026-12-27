// A user's own settings for one dashboard: the look, the face, pages they don't need, their favorites.
// HA keeps them per user on the server (frontend user data), which every user may write, admin or not,
// so a wall tablet's user sets them on the tablet and they survive a cleared cache or a new device.
import { cleanPages } from './config'
import type { FaceConfig, HomeAssistant, LookStyle, NavPosition, PagePath, RoomSettings, StrategyConfig, ThemeMode, UserRule } from './types'

export interface PersonalSettings {
  theme?: ThemeMode
  look?: LookStyle
  glass?: boolean
  room_pictures?: boolean
  room_cameras?: boolean
  primary_color?: string
  nav_position?: NavPosition
  /** The floors on Home as tabs, one at a time */
  floor_tabs?: boolean
  /** The floor Home opens on; '' = the one picked last, over the dashboard's */
  floor_start?: string
  /** false: the pages list the rooms without floor headings */
  page_floors?: boolean
  /** The face for this user; false switches it off */
  face?: FaceConfig | false
  /** Pages this user doesn't need, on top of what the dashboard hides */
  hide_pages?: PagePath[]
  /** This user's favorites, in place of the dashboard's */
  favorites?: string[]
  /** This user's own cards on Home and the pages, after the dashboard's */
  pages?: StrategyConfig['pages']
  /** This user's order of the groups and tiles on room pages, by area, set with "Arrange" on the page */
  room_order?: Record<string, Pick<RoomSettings, 'order' | 'group_order'>>
}

/** The dashboard open in this browser, by its url path */
export const currentDashboard = () => (typeof location === 'undefined' ? undefined : location.pathname.split('/')[1]) || 'lovelace'

/** The name the dashboard has in HA's dashboard list and sidebar; the default dashboard has none of its own */
export const dashboardTitle = (hass: HomeAssistant, dashboard = currentDashboard()) => hass.panels?.[dashboard]?.title || undefined

/** One entry per dashboard, so two HArmony Strategy dashboards keep their own settings */
export const personalKey = (dashboard: string) => `auto_dashboard:${dashboard}`

export async function loadPersonal(hass: HomeAssistant, dashboard: string): Promise<PersonalSettings | undefined> {
  try {
    const result = await hass.callWS?.<{ value?: PersonalSettings | null }>({ type: 'frontend/get_user_data', key: personalKey(dashboard) })
    const value = result?.value
    return value && typeof value === 'object' ? value : undefined
  } catch {
    // An older HA or no connection: the dashboard as the admin set it
    return undefined
  }
}

export async function savePersonal(hass: HomeAssistant, dashboard: string, settings: PersonalSettings | null) {
  await hass.callWS?.({ type: 'frontend/set_user_data', key: personalKey(dashboard), value: settings })
}

/** Whether the admin lets this user change their own settings */
export const personalAllowed = (rule?: UserRule) => rule?.settings !== false

/**
 * The dashboard config with the user's own settings on top. They only change how it looks and what the user
 * chose to see: rooms, access and the pages the admin hid stay as the admin set them.
 */
export function withPersonal(config: StrategyConfig, personal?: PersonalSettings): StrategyConfig {
  if (!personal) return config
  const pick = <K extends keyof PersonalSettings>(key: K) => (personal[key] !== undefined ? { [key]: personal[key] } : {})
  return {
    ...config,
    ...pick('theme'), ...pick('look'), ...pick('glass'), ...pick('room_pictures'), ...pick('room_cameras'), ...(personal.primary_color === '' ? { primary_color: undefined } : pick('primary_color')),
    ...pick('nav_position'), ...pick('floor_tabs'), ...pick('floor_start'), ...pick('page_floors'), ...pick('favorites'),
    ...(personal.pages ? { pages: mergePages(config.pages, personal.pages) } : {}),
    ...(personal.room_order ? { rooms: withRoomOrder(config.rooms, personal.room_order) } : {}),
  }
}

/** The user's order on top of the room's own settings; what they hid and their own cards stay */
function withRoomOrder(rooms: StrategyConfig['rooms'] = {}, order: NonNullable<PersonalSettings['room_order']>): StrategyConfig['rooms'] {
  const out = { ...rooms }
  for (const [area, own] of Object.entries(order)) {
    out[area] = { ...rooms[area], ...(own.order ? { order: own.order } : {}), ...(own.group_order ? { group_order: own.group_order } : {}) }
  }
  return out
}

/** The dashboard's own cards, then the user's, page by page and place by place */
function mergePages(base: StrategyConfig['pages'] = {}, own: NonNullable<StrategyConfig['pages']>): StrategyConfig['pages'] {
  const out = { ...base }
  for (const [path, page] of Object.entries(own) as [keyof typeof own, NonNullable<typeof own[keyof typeof own]>][]) {
    const before = base[path]?.cards ?? {}
    out[path] = { ...base[path], cards: {
      top: [...(before.top ?? []), ...(page.cards?.top ?? [])],
      bottom: [...(before.bottom ?? []), ...(page.cards?.bottom ?? [])],
    } }
  }
  return out
}

/** The face: the admin's rule "off" wins, then the user's own choice, then the rule's and the dashboard's. */
export function faceFor(config: StrategyConfig, rule?: UserRule, personal?: PersonalSettings): FaceConfig | undefined {
  if (rule?.face === false) return undefined
  if (personal?.face === false) return undefined
  if (!personal?.face && !rule?.face && !config.face) return undefined
  return { ...config.face, ...(rule?.face || {}), ...(personal?.face || {}) }
}

/**
 * What to store: only what differs from the dashboard, so a later change by the admin still reaches
 * everything the user left alone. Nothing left means no entry at all.
 */
export function personalDiff(draft: PersonalSettings, base: PersonalSettings): PersonalSettings | null {
  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(draft)) {
    // JSON drops undefined. An empty color explicitly opts out of a dashboard accent.
    if (key === 'primary_color' && !value && base.primary_color) out[key] = ''
    else if (key === 'hide_pages') {
      if ((value as string[] | undefined)?.length) out[key] = value
    } else if (key === 'pages') {
      const pages = cleanPages(value as PersonalSettings['pages'])
      if (pages) out[key] = pages
    } else if (!same(value, base[key as keyof PersonalSettings])) out[key] = value
  }
  return Object.keys(out).length ? (out as PersonalSettings) : null
}
