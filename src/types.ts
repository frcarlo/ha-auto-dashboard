// Minimal Home Assistant types, only what this dashboard reads.
import type { AnnounceConfig } from './announce'
import type { MoreInfoRules } from './more-info'

export interface HassEntity {
  entity_id: string
  state: string
  attributes: Record<string, any>
  last_changed?: string
  last_updated?: string
}

export interface EntityRegistryEntry {
  entity_id: string
  name?: string | null
  icon?: string | null
  device_id?: string | null
  area_id?: string | null
  labels?: string[]
  hidden?: boolean
  entity_category?: string | null
  display_precision?: number
  /** Integration that provides the entity, e.g. androidtv_remote */
  platform?: string
  /** The integration's own key for what the entity is, the same in every language (e.g. untis' next_lesson) */
  translation_key?: string | null
}

export interface DeviceRegistryEntry {
  id: string
  name?: string | null
  name_by_user?: string | null
  model?: string | null
  area_id?: string | null
  labels?: string[]
  /** 'service' for an integration's own entry that is no device in the house */
  entry_type?: string | null
  disabled_by?: string | null
  manufacturer?: string | null
  /** [integration, id]: the ids the integrations know the device by (Sonos' RINCON_…, a Cast UUID) */
  identifiers?: [string, string][]
  /** [kind, value], e.g. ['mac', 'aa:bb:…'] */
  connections?: [string, string][]
}

export interface AreaRegistryEntry {
  area_id: string
  name: string
  icon?: string | null
  floor_id?: string | null
  labels?: string[]
  /** Sensors picked for the area in HA (Settings → Areas) */
  temperature_entity_id?: string | null
  humidity_entity_id?: string | null
  /** Picture uploaded for the area in HA */
  picture?: string | null
}

export interface FloorRegistryEntry {
  floor_id: string
  name: string
  level?: number | null
  icon?: string | null
}

export interface HomeAssistant {
  states: Record<string, HassEntity>
  entities: Record<string, EntityRegistryEntry>
  devices: Record<string, DeviceRegistryEntry>
  areas: Record<string, AreaRegistryEntry>
  floors?: Record<string, FloorRegistryEntry>
  themes: { darkMode: boolean }
  language: string
  locale?: { language: string }
  user?: { id: string; name: string; is_admin?: boolean }
  /** The sidebar's panels this user may open; an add-on's panel names it as `config.addon` (older HA: `config.ingress`) */
  panels?: Record<string, { url_path?: string; title?: string | null; config?: { addon?: string; ingress?: string } | null }>
  /** The actions HA offers and their fields, which tell what this version can do */
  services?: Record<string, Record<string, { fields?: Record<string, unknown> }>>
  /** HA's core settings; the currency for prices */
  config?: { currency?: string }
  callService(domain: string, service: string, data?: Record<string, unknown>, target?: Record<string, unknown>): Promise<unknown>
  callWS?<T>(msg: Record<string, unknown>): Promise<T>
  /** HA's REST API, e.g. calendar events */
  callApi?<T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: Record<string, unknown>): Promise<T>
  /** Subscriptions, e.g. weather forecasts, which HA no longer keeps in the state */
  connection?: { subscribeMessage<T>(callback: (msg: T) => void, msg: Record<string, unknown>): Promise<() => void> }
  formatEntityState?(stateObj: HassEntity, state?: string): string
  formatEntityAttributeValue?(stateObj: HassEntity, attribute: string, value?: unknown): string
}

export type ThemeMode = 'auto' | 'dark' | 'light'

/** Groups on a room page, by what the entities do */
export type GroupKey =
  | 'light' | 'climate' | 'shading' | 'awning' | 'opening' | 'gate' | 'lock' | 'media' | 'outlet' | 'switch'
  | 'select' | 'motion' | 'safety' | 'sensor' | 'scene' | 'timer' | 'button'

/** Where own cards go on a room page: top, bottom, or at the end of a group */
export type CardSlot = 'top' | 'bottom' | GroupKey

/** Per-room settings under `rooms: <area_id>:` */
export interface RoomSettings {
  hide_groups?: GroupKey[]
  group_order?: GroupKey[]
  /** Entity ids in the order they should appear within their group */
  order?: string[]
  /** Plain Lovelace card configs */
  cards?: Partial<Record<CardSlot, Record<string, unknown>[]>>
  /** Picture behind this room's page instead of the dashboard's background_image */
  background_image?: string
  /** Noir: one of the bundled pictures on this room's card, over its own picture and cameras (room-kind.ts) */
  card_picture?: string
  /** The card's picture behind this room's page; unset follows room_backgrounds. Its own background_image wins. */
  card_background?: boolean
}

/** Own cards on a page under `pages: <page>:`, like a room's: plain Lovelace configs at the top or the bottom */
export interface PageSettings {
  cards?: Partial<Record<'top' | 'bottom', Record<string, unknown>[]>>
  /** Picture behind this page instead of the dashboard's background_image */
  background_image?: string
}

/** Pages that take own cards: Home and the pages in the nav bar */
export type OwnCardsPage = 'home' | PagePath

/** What the viewing user may operate. Only shapes the UI; HA itself does not enforce it. */
export type Access = 'full' | 'no_critical' | 'read_only'

/** Look options of the dashboard, passed on to every card. */
/**
 * harmony: slate and indigo, round and soft; paper: graphite and one signal orange, flat with hairlines;
 * noir: near black with a warm glow, mint for what is switched, large soft corners
 */
export type LookStyle = 'harmony' | 'paper' | 'noir'

export interface Look {
  theme?: ThemeMode
  look?: LookStyle
  glass?: boolean
  /** Accent as hex (#0ea5e9); HArmony also derives background, surfaces and text from it */
  primary_color?: string
}

/** Options shared by every card the strategy emits: the look and what the viewing user may operate. */
export interface CardLook extends Look {
  access?: Access
}

export type PagePath = 'lights' | 'climate' | 'covers' | 'security' | 'cameras' | 'music' | 'calendar' | 'lists' | 'energy' | 'maintenance'

/** Per-user rule under `users:`, keyed by user name, first name, user id or `default`. */
export type FaceStyle = 'clock' | 'analog' | 'photo' | 'calendar'

/** A calm full-screen view after a while without a touch, for a tablet on the wall */
export interface FaceConfig {
  /** Seconds without a touch, default 120; 0 shows the face right away */
  after?: number
  style?: FaceStyle
  /** Photo face: a folder of HA's media shown picture by picture, e.g. an Immich album (media-source://immich/…) */
  album?: string
  /** Seconds per picture of the album, default 30 */
  interval?: number
  /** false: the album in its own order instead of shuffled */
  shuffle?: boolean
  /**
   * Minutes after the face appears until the screen goes dark, 0 or unset: never. Only in the Kiosk Satellite app,
   * which turns its own panel off; the app's own screensaver, which would do it otherwise, stays off for the face.
   */
  screen_off?: number
}

/**
 * Chips in the status bar that can be hidden; `school` is cancelled and changed lessons, the rest from `warning` on
 * are what's coming up: weather warnings, the bin to put out, birthdays, parcels, appliances that finished, stuffy rooms,
 * windows open while the room heats
 */
export type StatusChip = 'presence' | 'timers' | 'lights' | 'openings' | 'unlocked' | 'heating' | 'media' | 'gaming' | 'battery' | 'unavailable' | 'school' | EventKey

export type EventKey = 'warning' | 'waste' | 'birthday' | 'parcel' | 'appliance' | 'co2' | 'window_heat'

export interface UserRule {
  /** The face for this user only; false switches the dashboard's face off */
  face?: FaceConfig | false
  areas?: string[]
  floors?: string[]
  hide_pages?: PagePath[]
  /** Status chips this user doesn't see, on top of the dashboard's */
  hide_chips?: StatusChip[]
  /** full (default), no_critical: no locks, alarm panels or bulk actions like "all off", read_only: nothing can be switched */
  access?: Access
  /** false: the user can't change their own look, face, pages and favorites on the settings page */
  settings?: boolean
}

export type NavPosition = 'bottom' | 'top' | 'left' | 'right'

/** Measurements a sensor at the house can give the weather card instead of the forecast service */
export type WeatherSensorKey = 'temperature' | 'humidity' | 'pressure' | 'wind_speed' | 'wind_bearing' | 'rain' | 'illuminance'

export type ApplianceKind = 'dishwasher' | 'washer' | 'dryer' | 'oven' | 'appliance'

/**
 * An appliance set up by hand under `appliances:`, for one that brings no operation state of its own
 * (a dryer on a smart plug). `status` is a state sensor, a binary sensor or a power sensor.
 */
export interface ApplianceConfig {
  status: string
  name?: string
  kind?: ApplianceKind
  area?: string
  progress?: string
  end?: string
  remaining?: string
  program?: string
  phase?: string
  door?: string
  power?: string
  /** An energy counter for what it used today; by default the one on its device or its plug */
  energy?: string
  notices?: string[]
}

/**
 * A popup under `popups:`: when the trigger fires (the doorbell rings), every open dashboard shows a window with
 * the camera and buttons for the door. Camera and buttons are found from the trigger's device and room when left out.
 */
export interface PopupRule {
  /** A binary sensor, input boolean or event entity, e.g. the doorbell's visitor sensor */
  trigger: string
  camera?: string
  /** Locks (open, unlock, lock) and buttons, scripts or switches; unset = the locks in the trigger's room */
  actions?: string[]
  title?: string
  /** Seconds the window stays after the trigger fired, 60 by default; it stays while the trigger is still on */
  close_after?: number
  /** The state that fires it, on by default; event entities fire on every new event */
  to?: string
}

export interface StrategyConfig extends Look {
  type: string
  /** Room cards show the area's picture from HA behind them (default true) */
  room_pictures?: boolean
  /** Noir room cards show a camera's still for rooms without a picture of their own (default true) */
  room_cameras?: boolean
  /** Room pages show their card's picture behind them (default false); rooms: <area>: card_background overrides it */
  room_backgrounds?: boolean
  /** Home shows a bundled picture of the house behind its cards when no background_image is set (default false) */
  home_background?: boolean
  /** The pages (lights, climate, energy…) show a bundled picture of their theme behind their cards when no background_image is set (default false) */
  page_backgrounds?: boolean
  /** Devices with many settings (coffee machine, robot vacuum) as one card on their room page (default true) */
  device_cards?: boolean
  /** The house above the climate page's rooms: average, coldest and warmest room, rooms below target (default true) */
  climate_overview?: boolean
  /** The last day of every room beneath the house on the climate page (default true) */
  climate_trend?: boolean
  /** Who was where over the last hours, on the security page (default true) */
  occupancy?: boolean
  /** Hours on that timeline (default 12) */
  occupancy_hours?: number
  title?: string
  /** Only these areas (e.g. a dashboard for one room) */
  areas?: string[]
  /** Only areas on these floors */
  floors?: string[]
  nav_position?: NavPosition
  /** Home shows one floor at a time, the floors as tabs above the rooms; per user in the settings */
  floor_tabs?: boolean
  /** With floor_tabs, the floor Home opens on (a floor id); unset = the one picked last on this device */
  floor_start?: string
  /** false: lights, climate, covers, security and energy list the rooms without floor headings; per user in the settings */
  page_floors?: boolean
  /** Pages left out for everyone, admins included; per user under users */
  hide_pages?: PagePath[]
  users?: Record<string, UserRule>
  hide_areas?: string[]
  area_order?: string[]
  /** Floor ids in the order the dashboard shows them; the others follow by level */
  floor_order?: string[]
  hide_domains?: string[]
  /** Label ids: entities, devices and areas with one of them are left out */
  hide_labels?: string[]
  /** Single entities left out everywhere (set per room in the editor) */
  hide_entities?: string[]
  rooms?: Record<string, RoomSettings>
  /** Own cards on Home and the other pages, e.g. pages: { maintenance: { cards: { top: [...] } } } */
  pages?: Partial<Record<OwnCardsPage, PageSettings>>
  /** Entities shown on Home and, for those in a room, at the top of the room page */
  favorites?: string[]
  /** Scenes and scripts in the row on Home; unset = every visible scene */
  scenes?: string[]
  /** To-do lists on Home; unset = every visible list, hide_domains: [todo] hides them all */
  todo_lists?: string[]
  /** With primary_color: false keeps HA's header, sidebar and dialogs in HA's theme */
  ha_colors?: boolean
  /** false: no quick search (magnifier in the nav bar, "/" on a keyboard) */
  search?: boolean
  /** Picture behind the cards: a URL like /local/garten.jpg or a media-source:// id from an upload; replaces the glass light */
  background_image?: string
  /** Areas outside the house (garden, terrace): their average is "outside", and they don't count indoors */
  outdoor_areas?: string[]
  /** The power sensor for the whole house's consumption (e.g. a P1 meter); unset = HA's energy settings */
  house_power?: string
  /**
   * Limits for the house tiles on Home: power in watts, gas and water per day in the meter's unit. A tile turns
   * amber from 80 % of its limit and red past it. Without one it compares with what is usual at this time of day.
   */
  energy_limits?: { power?: number; gas?: number; water?: number }
  /** Weather on Home; unset = the first weather entity, hide_domains: [weather] hides it */
  weather_entity?: string
  /** Warning entities shown with the weather: NINA binary sensors, a DWD warnings sensor, or any on/off */
  weather_warnings?: string[]
  /** Own sensors for the weather card, e.g. temperature: sensor.aussen_temperatur */
  weather_sensors?: Partial<Record<WeatherSensorKey, string>>
  /** Days of forecast under the weather, 3 by default */
  forecast_days?: number
  /** Hours of forecast under the weather on a wide card (default 24, 0 = none) */
  forecast_hours?: number
  /** Appliances besides those found from their devices; one with a found appliance's status replaces it */
  appliances?: ApplianceConfig[]
  /** Apps on the TV cards' buttons, by key: netflix, prime, youtube, magenta, disney, spotify, plex, kodi */
  tv_apps?: string[]
  /** Calendars on the calendar page; unset = every visible calendar, hide_domains: [calendar] drops the page */
  calendars?: string[]
  /** false: the calendar page only shows events, no adding, changing or deleting */
  calendar_edit?: boolean
  /**
   * Whose calendars are whose, for the calendar's people view: person → calendars. Without an entry a calendar
   * named with the person's first name is theirs; an empty list leaves the person out.
   */
  calendar_people?: Record<string, string[]>
  /** false: no school cards (WebUntis) on Home; the pupils' rooms keep theirs */
  school_home?: boolean
  /**
   * Announcements: a button in Home's scenes row opens a window that reads a text out on the speakers picked. Its
   * voice (a tts entity), the speakers (unset = Music Assistant's players), a volume and fixed texts. Off by default:
   * true turns it on with the defaults
   */
  announce?: boolean | AnnounceConfig
  /** false: no chips for cancelled and changed lessons on Home */
  school_chips?: boolean
  /** Status chips nobody sees, e.g. [unavailable]; per user under users */
  hide_chips?: StatusChip[]
  /** CO₂ in ppm from which a room gets a chip, 1200 by default */
  co2_limit?: number
  /** Humidity in % from which a room gets the airing chip, 70 by default */
  humidity_limit?: number
  /**
   * The good-night check behind a button in Home's scenes row: what is still on or open, then the night scene
   * (a scene, script, helper or switch) and the alarm (the only panel in the rooms when unset); false removes it
   */
  good_night?: false | { scene?: string; alarm?: string; alarm_mode?: 'armed_home' | 'armed_night' | 'armed_away' }
  /** false: no "Leave home" button beside it; leaving uses the same alarm, armed away */
  leave_home?: boolean
  /** The face after a while without a touch; per user under users */
  face?: FaceConfig
  /** Options for the kiosk-mode plugin (hide HA's header and sidebar), passed on to it as they are */
  kiosk_mode?: Record<string, unknown>
  /** Windows that open on every dashboard when something happens, e.g. the camera and door buttons when it rings */
  popups?: PopupRule[]
  /**
   * What a tap opens in place of HA's dialog, by device type or entity: a card (e.g. { type: custom:mini-media-player }),
   * `player` for the dashboard's own player, or false for HA's dialog. Music speakers open the player by default.
   */
  more_info?: MoreInfoRules
}
