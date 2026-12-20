import { isRoomKind } from './room-kind'
import { defaultRoomPicture, PICTURES, HOME_PICTURE } from './room-pictures'
import { PAGE_PICTURES } from './page-pictures'
import { accessOf, intersect, ruleFor } from './access'
import { normalizeConfig } from './config'
import { currentDashboard, dashboardTitle, faceFor, loadPersonal, personalAllowed, withPersonal } from './personal'
import { t, type Key } from './i18n'
import {
  SECURITY_GROUPS, GROUP_ORDER, allEntities, areaEntities, arrangeRoom, averageClimate, hideOf, bulkControl, coverKind, entityAreaId, favoriteEntities, isRoomFavorite,
  floorsWithAreas, groupEntities, groupOf, isPower, meterSensors, powerSources, sceneEntities, socketReadings, type EnergyPrefs,
} from './model'
import { domainOf, entityName, shortName } from './presentation'
import { occupancyRooms } from './occupancy'
import { weatherEntity, weatherSensors } from './weather'
import { applianceEntities, doublePower, findAppliances, findTvs } from './appliances'
import { findSatellites } from './satellites'
import { findAreaPresence } from './area-presence'
import { deviceSettings, findDeviceCards } from './devices'
import { findCameras } from './cameras'
import { findSchools, schoolIds, type School } from './school'
import { announceSettings } from './announce'
import { co2Sensors, findEventSources, humiditySensors, windowContacts, windowHeatRooms } from './events'
import { resolvePopups } from './popups'
import type { MoreInfoSettings } from './more-info'
import { meterSources } from './meters'
import { findMusicPlayers, findSpotifyBrowsers } from './music'
import { tvApps } from './tv-apps'
import { imageBackground, isHexColor, lookBackground } from './styles/palette'
import { printers } from './printers'
import type { NavItem } from './cards/nav-bar'
import type { SearchSettings } from './search'
import type { GoodNightSettings } from './good-night'
import type { FaceSettings } from './cards/face'
import type { AreaRegistryEntry, CardSlot, GroupKey, HassEntity, HomeAssistant, OwnCardsPage, PagePath, StrategyConfig } from './types'
import { peopleCalendars } from './calendar'
import { presetSchedule, zoneOf } from './preset-schedule'

type Card = Record<string, unknown>
type Section = { type: 'grid'; column_span?: number; cards: Card[] }
type View = Record<string, unknown>

const MAX_COLUMNS = 4
/** The tab of the rooms without a floor */
const NO_FLOOR = 'no_floor'

const areaPath = (areaId: string) => `area-${areaId}`
const dashboardPath = currentDashboard

function heading(text: string, icon?: string | null, navigateTo?: string, style: 'title' | 'subtitle' = 'title'): Card {
  return {
    type: 'heading',
    heading: text,
    heading_style: style,
    ...(icon ? { icon } : {}),
    ...(navigateTo ? { tap_action: { action: 'navigate', navigation_path: `/${dashboardPath()}/${navigateTo}` } } : {}),
  }
}

const fullWidth = (cards: Card[]): Section => ({ type: 'grid', column_span: MAX_COLUMNS, cards })
/** HA's own floor icons by level, for floors without an icon of their own */
const floorIcon = (level?: number | null) =>
  level === undefined || level === null ? 'mdi:layers-outline' : level < 0 ? 'mdi:home-floor-negative-1' : `mdi:home-floor-${Math.min(3, level)}`

/**
 * Own cards at the top or the bottom of a page, each in a section of its own, so they sit side by side where there is
 * room and stack on a phone. `column_span` on a card (1 to 4) sets how wide its section is; it is taken off the card.
 * A horizontal stack already puts its cards side by side, so without a column_span it gets the whole width.
 * The card fills its section unless it brings its own grid_options: stacks and many custom cards would take
 * only part of it otherwise.
 */
export function ownSections(cards: Card[] | undefined, span?: number): Section[] {
  return (cards ?? []).map(card => {
    const { column_span, ...rest } = card
    const preset = column_span ?? (rest.type === 'horizontal-stack' ? MAX_COLUMNS : span)
    const width = Math.min(MAX_COLUMNS, Math.max(1, Math.round(Number(preset) || 1)))
    const filled = rest.grid_options || rest.layout_options ? rest : { ...rest, grid_options: { columns: 'full' } }
    return { type: 'grid', ...(preset !== undefined ? { column_span: width } : {}), cards: [filled] }
  })
}

/** Areas outdoors by their name, for sensors that mean nothing inside (humidity) */
const OUTSIDE = /garten|garden|terras|terrace|balkon|balcon|patio|au(ß|ss)en|outdoor|outside/i

/** Build the generated dashboard. Runs in the browser whenever the dashboard loads. */
export async function generateDashboard(rawConfig: StrategyConfig, hass: HomeAssistant) {
  const baseConfig = normalizeConfig(rawConfig)
  // The viewing user's rule narrows rooms and pages on top of the dashboard's own filter.
  // HA runs the strategy in each browser with that browser's user, so every user gets their own dashboard.
  const rule = ruleFor(baseConfig.users, hass.user)
  const access = accessOf(rule)
  // The user's own settings (look, face, pages, favorites) on top, unless the admin keeps this user to the rule
  const allowPersonal = personalAllowed(rule)
  const personal = allowPersonal ? await loadPersonal(hass, dashboardPath()) : undefined
  const config: StrategyConfig = withPersonal({
    ...baseConfig,
    areas: intersect(baseConfig.areas, rule?.areas),
    floors: intersect(baseConfig.floors, rule?.floors),
  }, personal)
  // Pages the user chose not to see: left out of the nav bar and the views, still offered on the settings page
  const ownHidden = new Set<string>(personal?.hide_pages ?? [])
  const look = {
    ...(config.theme ? { theme: config.theme } : {}),
    ...(config.look === 'paper' || config.look === 'noir' ? { look: config.look } : {}),
    ...(config.glass ? { glass: true } : {}),
    ...(isHexColor(config.primary_color) ? { primary_color: config.primary_color } : {}),
    ...(access !== 'full' ? { access } : {}),
  }
  const hide = hideOf(config)
  // Cards filter on their own, so they get the same options
  const hideOpts = {
    ...(config.hide_domains?.length ? { hide_domains: config.hide_domains } : {}),
    ...(config.hide_labels?.length ? { hide_labels: config.hide_labels } : {}),
    ...(config.hide_entities?.length ? { hide_entities: config.hide_entities } : {}),
  }
  const floors = floorsWithAreas(hass, config)
  const areas = floors.flatMap(f => f.areas)
  // The floors as the tabs and the settings name them
  const floorTabs = floors.map(g => ({ id: g.floor?.floor_id ?? NO_FLOOR, name: g.floor?.name ?? t(hass, 'other_rooms') }))
  // areas/floors narrow the whole dashboard, e.g. to one room for a wall tablet
  const scoped = !!(config.areas?.length || config.floors?.length)
  if (scoped && !areas.length) {
    const who = rule ? ` (Nutzer ${hass.user?.name})` : ''
    throw new Error(`Auto Dashboard: keine Räume mit Geräten für areas ${JSON.stringify(config.areas ?? [])} / floors ${JSON.stringify(config.floors ?? [])}${who}`)
  }
  const areaIds = scoped ? areas.map(a => a.area_id) : undefined
  const all = allEntities(hass, hide, areaIds)
  const position = config.nav_position ?? 'bottom'

  // A socket shows its power and energy on its tile; its single readings leave the room's sensors
  const sockets = socketReadings(hass)
  const tile = (entity: HassEntity, areaName?: string): Card => {
    const socket = sockets.get(entity.entity_id)
    return {
      type: 'custom:ad-tile', entity: entity.entity_id, ...(areaName ? { area_name: areaName } : {}),
      ...(socket?.power ? { power: socket.power } : {}), ...(socket?.energy ? { energy: socket.energy } : {}), ...look,
    }
  }
  // Heading with one control for the whole group (all lights of a room, all covers, ...)
  const groupHeading = (title: string, entities: HassEntity[], extra: Card = {}): Card => {
    const bulk = bulkControl(entities)
    return {
      type: 'custom:ad-group-heading', title, entities: bulk.entities.map(e => e.entity_id),
      ...(bulk.control ? { control: bulk.control } : {}), ...extra, ...look,
    }
  }
  const favorites = favoriteEntities(hass, config.favorites, areaIds)
  const scenes = sceneEntities(hass, config.scenes, hide, areaIds)
  const ofDomain = (domain: string) => (e: HassEntity) => domainOf(e.entity_id) === domain
  const cameras = all.filter(ofDomain('camera'))
  // HA's own cards for what it draws best: camera streams, editable to-do lists, statistics graphs
  // Under its room's heading a camera named like the room shows no caption, a "Garage Einfahrt" just "Einfahrt"
  // One camera per device: a doorbell's sub stream, main stream and snapshots are one camera
  const cameraInfos = findCameras(hass, cameras, hide)
  const cameraCard = (e: HassEntity, areaName?: string, own?: string): Card => {
    const name = own ?? entityName(e)
    const label = shortName(name, areaName)
    return {
      type: 'picture-entity', entity: e.entity_id, show_state: false, camera_view: 'auto', grid_options: { columns: 12 },
      ...(areaName && name.trim().toLowerCase() === areaName.trim().toLowerCase() ? { show_name: false } : label !== name ? { name: label } : {}),
    }
  }
  // Appliances and TVs get their own cards; what those cards show leaves the room page's groups
  const appliances = findAppliances(hass, config.appliances, hide, areaIds)
  const tvs = findTvs(hass, hide, areaIds)
  // Voice satellites: their player, timers and settings as one card in their room
  const satellites = findSatellites(hass, hide, areaIds)
  // Area Occupancy Detection: status, probability, activity and threshold as one card in their room
  const presences = findAreaPresence(hass, hide, areaIds)
  // Pupils with a WebUntis timetable: a card on Home and in their room, their many sensors in it instead of as tiles
  const schools = findSchools(hass, hide, areaIds)
  // An appliance's switches and buttons (intensive zone, half load, pause) go into the window its card opens
  const applianceSettings = new Map(appliances.map(a => {
    const device = hass.entities[a.status]?.device_id
    const settings = device ? deviceSettings(hass, device, a.area ?? '', all) : undefined
    // Readings the card shows already (state, progress, door, salt) stay off the window
    const shown = new Set(applianceEntities(hass, a))
    return [a, settings && { ...settings, entities: settings.entities.filter(id => !shown.has(id) || !/^(binary_)?sensor\./.test(id)) }] as const
  }))
  const claimed = new Set([
    ...schoolIds(schools),
    // Only its settings leave the page; its readings stay where they were (its power under Sensors)
    ...[...applianceSettings.values()].flatMap(s => s?.entities.filter(id => !/^(binary_)?sensor\./.test(id)) ?? []),
    ...appliances.flatMap(a => applianceEntities(hass, a)),
    ...[...sockets.values()].flatMap(s => s.readings),
    ...tvs.flatMap(tv => [tv.entity, ...(tv.remote ? [tv.remote] : []), ...tv.others]),
    ...satellites.flatMap(s => s.entities),
    ...presences.flatMap(p => p.entities),
  ])
  // Devices another card shows already get no device card for their leftovers
  const claimedDevices = new Set([...claimed].map(id => hass.entities[id]?.device_id).filter((id): id is string => !!id))
  const applianceCard = (appliance: (typeof appliances)[number], home = false): Card =>
    ({
      type: 'custom:ad-appliance', appliance, ...(home ? { only_active: true } : {}),
      ...(applianceSettings.get(appliance) ? { settings: applianceSettings.get(appliance), ...(appliance.area ? { area_name: hass.areas[appliance.area]?.name } : {}) } : {}),
      ...look,
    })
  const outdoor = config.outdoor_areas ?? []
  const indoor = areas.filter(a => !outdoor.includes(a.area_id))
  // Pages hidden on the dashboard go for everyone, a rule's on top of them for that user
  const pageAllowed = (path: PagePath) => !config.hide_pages?.includes(path) && !rule?.hide_pages?.includes(path)
  // Chips hidden for everyone, plus the user's own
  const hiddenChips = [...new Set([...(config.hide_chips ?? []), ...(rule?.hide_chips ?? []), ...(config.school_chips === false ? ['school' as const] : [])])]
  const chipOpts = hiddenChips.length ? { hide_chips: hiddenChips } : {}
  // What's coming up: bins, warnings, birthdays and parcels for the whole house; CO₂ and appliances in the shown rooms
  const allIds = all.map(e => e.entity_id)
  const co2 = co2Sensors(hass, allIds)
  // Humidity indoors only: a terrace at 90 % wants no airing. Outside is what the config says, the outdoor sensor of
  // the weather, a weather service's sensors (their device has a weather entity), and a room named like a garden or balcony
  const weatherDevices = new Set(Object.values(hass.entities).filter(e => e.entity_id.startsWith('weather.') && e.device_id).map(e => e.device_id))
  const outside = (id: string) => {
    const area = entityAreaId(hass, id) ?? ''
    const device = hass.entities[id]?.device_id
    return outdoor.includes(area) || id === config.weather_sensors?.humidity || (!!device && weatherDevices.has(device)) ||
      OUTSIDE.test(hass.areas[area]?.name ?? '')
  }
  const humidity = humiditySensors(hass, allIds).filter(id => !outside(id))
  // The windows of the rooms that can want airing: one open there, and the room is being aired already
  const airAreas = new Set([...co2, ...humidity].map(id => entityAreaId(hass, id)))
  const airWindows = windowContacts(hass, allIds).filter(id => airAreas.has(entityAreaId(hass, id)))
  const windowHeat = windowHeatRooms(hass, allIds)
  const events = findEventSources(hass, {
    hide, co2, humidity, air_windows: airWindows, window_heat: windowHeat, appliances, warnings: config.weather_warnings,
    co2_limit: config.co2_limit, humidity_limit: config.humidity_limit, hidden: hiddenChips,
    skipCalendars: new Set(schools.map(s => s.timetable).filter((id): id is string => !!id)),
  })
  // A room page: its own CO₂, humidity and windows only
  const roomEvents = (areaId: string) => {
    const here = (id: string) => entityAreaId(hass, id) === areaId
    const air = !hiddenChips.includes('co2')
    const ids = air ? co2.filter(here) : []
    const damp = air ? humidity.filter(here) : []
    const heat = hiddenChips.includes('window_heat') ? [] : windowHeat.filter(r => r.area === areaId)
    const own = {
      ...(ids.length ? { co2: ids, ...(config.co2_limit ? { co2_limit: config.co2_limit } : {}) } : {}),
      ...(damp.length ? { humidity: damp, ...(config.humidity_limit ? { humidity_limit: config.humidity_limit } : {}) } : {}),
      ...((ids.length || damp.length) && airWindows.some(here) ? { air_windows: airWindows.filter(here) } : {}),
      ...(heat.length ? { window_heat: heat } : {}),
    }
    return Object.keys(own).length ? { events: own } : {}
  }
  // The energy settings know the house meter; without them (or without access) the rooms' sum stands in
  const prefs = await hass.callWS?.<EnergyPrefs>({ type: 'energy/get_prefs' }).catch(() => undefined)
  const sources = powerSources(hass, prefs, config.house_power)
  const sourceOpts = sources ? { power_sources: sources } : {}
  // The meters themselves (and their phases) are the house, not a consumer in the room they sit in; an appliance
  // measured by its plug and by itself counts once, through the plug
  const skipPower = [...new Set([...meterSensors(hass, sources), ...doublePower(hass, appliances)])]
  const consumer = (e: HassEntity) => isPower(e) && !skipPower.includes(e.entity_id)
  const skipOpts = skipPower.length ? { skip_power: skipPower } : {}
  // Gas and water: the meters HA's energy settings name, used today on Home, more on the energy page
  const meters = config.hide_domains?.includes('sensor') ? [] : meterSources(hass, prefs)
  const hasPower = all.some(consumer) || !!sources
  const hasEnergy = pageAllowed('energy') && (hasPower || meters.length > 0)
  const hasMaintenance = pageAllowed('maintenance')
  // The weather card takes over outside (and the weather next to the clock); inside stays a tile next to power
  const weather = weatherEntity(hass, config)
  // The temperature outside, for windows open long on a cold day: the house's own sensor, else the weather's
  const outsideSensor = config.weather_sensors?.temperature
  const outsideTemp = outsideSensor && hass.states[outsideSensor] ? outsideSensor : weather
  const outsideOpts = outsideTemp ? { outside_temperature: outsideTemp } : {}
  const outsideTile = weather ? [] : outdoor
  const showClimate = averageClimate(hass, indoor, hide).temperature !== undefined || outsideTile.length > 0

  // Heating plans: Preset Heating Schedule where it is installed, its zones switching presets; the schedule helpers
  // it was imported from drive nothing then. Otherwise HA's schedule helpers, house-wide like the calendars.
  const heating = config.hide_domains?.includes('schedule') ? undefined : presetSchedule(hass, hide)
  const schedules = heating || config.hide_domains?.includes('schedule') ? [] : allEntities(hass, hide).filter(ofDomain('schedule')).map(e => e.entity_id)
  const roomSchedules = (areaId: string) => schedules.filter(id => entityAreaId(hass, id) === areaId)
  const roomZone = (entities: HassEntity[]) => heating
    ? zoneOf(hass, heating.zones, entities.filter(e => domainOf(e.entity_id) === 'climate').map(e => e.entity_id)) : undefined
  // The rooms' window contacts, for "Window open" on the climate page
  const windows = windowContacts(hass, allIds)
  const roomWindows = (areaId: string) => windows.filter(id => entityAreaId(hass, id) === areaId)

  // Domain pages: which entities, and how the header counts and acts on them
  const domainPages = [
    {
      path: 'lights', icon: 'mdi:lightbulb-group', title: t(hass, 'lights'),
      // What happened today, beside the tiles
      activity: true,
      pick: (e: HassEntity) => domainOf(e.entity_id) === 'light',
      count_label: 'n_on', action: { label: 'all_off', icon: 'mdi:lightbulb-off-outline', service: 'turn_off' },
      // An index beside the rooms with how many lights are on in each, like Security and Energy
      indexed: true, badge: 'on' as const,
    },
    {
      path: 'climate', icon: 'mdi:thermostat', title: t(hass, 'climate'),
      pick: (e: HassEntity) => groupOf(e) === 'climate' ||
        (domainOf(e.entity_id) === 'sensor' && ['temperature', 'humidity'].includes(e.attributes.device_class)),
      counts: (e: HassEntity) => groupOf(e) === 'climate',
      // The rooms by floor in one card, as compact cards or a list: the thermostat, the room's humidity, the window
      roomsCard: (groups: { title?: string; rooms: { area: AreaRegistryEntry; entities: HassEntity[] }[] }[]): Card => ({
        type: 'custom:ad-climate-rooms', ...look, ...(config.climate_overview === false ? { overview: false } : {}),
        ...(config.climate_trend === false ? { trend: false } : {}),
        groups: groups.map(g => ({
          ...(g.title ? { title: g.title } : {}),
          rooms: g.rooms.map(({ area, entities }) => ({
            area: area.area_id, path: areaPath(area.area_id), entities: entities.map(e => e.entity_id),
            ...(roomSchedules(area.area_id).length ? { schedules: roomSchedules(area.area_id) } : {}),
            ...(roomZone(entities) ? { zone: roomZone(entities) } : {}),
            ...(roomWindows(area.area_id).length ? { windows: roomWindows(area.area_id) } : {}),
            // A garden or terrace stays out of the house's average
            ...(outdoor.includes(area.area_id) || OUTSIDE.test(area.name) ? { outdoor: true } : {}),
          })),
        })),
      }),
      // The week of each plan beneath the rooms, a day to change on a tap
      after: (): Section[] => heating ? [fullWidth([
        heading(t(hass, 'ps.heading'), 'mdi:radiator'),
        { type: 'custom:ad-preset-schedule', ...heating, ...look },
      ])] : schedules.length ? [fullWidth([
        heading(t(hass, 'sched.heading'), 'mdi:calendar-clock'),
        { type: 'custom:ad-schedules', entities: schedules, ...look },
      ])] : [],
    },
    {
      path: 'covers', icon: 'mdi:window-shutter', title: t(hass, 'covers'),
      // What happened today, beside the tiles
      activity: true,
      // Shading and awnings: garage doors and window drives belong to security, so "all down" never moves them
      pick: (e: HassEntity) => domainOf(e.entity_id) === 'cover' && ['shading', 'awning'].includes(coverKind(e)),
      // Blinds and awnings of a room each get their own heading, so up/down never mixes with out/in
      split: (e: HassEntity) => coverKind(e),
      count_label: 'n_open', action: { label: 'all_close', icon: 'mdi:arrow-down', service: 'close_cover' },
      indexed: true, badge: 'on' as const,
    },
    {
      path: 'security', icon: 'mdi:shield-home-outline', title: t(hass, 'security'),
      // What happened today, beside the tiles
      activity: true,
      pick: (e: HassEntity) => SECURITY_GROUPS.includes(groupOf(e)!), count_label: 'n_open',
      // Many rooms with a few sensors each: an index beside them tells where something is open
      indexed: true,
      // Motion and smoke are not "open"; only openings, gates and locks count
      counts: (e: HassEntity) => ['opening', 'gate', 'lock'].includes(groupOf(e)!),
      // Who was where over the last hours, above the rooms' tiles
      before: (entities: HassEntity[]): Card[] => {
        if (config.occupancy === false) return []
        const rooms = occupancyRooms(hass, entities, areas, areaPath)
        return rooms.length >= 2 ? [{ type: 'custom:ad-occupancy', rooms, ...(config.occupancy_hours ? { hours: config.occupancy_hours } : {}), ...look }] : []
      },
    },
    {
      path: 'cameras', icon: 'mdi:cctv', title: t(hass, 'cameras'),
      pick: ofDomain('camera'),
      // The pictures side by side and what they saw today, instead of one section per room
      whole: (): Card[] => [{ type: 'custom:ad-cameras', cameras: cameraInfos, nav_position: position, ...look }],
    },
  ]
    .filter(page => pageAllowed(page.path as PagePath))
    .map(page => ({ ...page, entities: all.filter(page.pick) }))
    .filter(page => page.entities.length)

  // Calendars rarely belong to a room, so the page takes them from the whole house
  const calendars = config.hide_domains?.includes('calendar') || !pageAllowed('calendar') ? []
    : config.calendars?.length ? favoriteEntities(hass, config.calendars).filter(ofDomain('calendar'))
    // A school timetable has a card of its own; on the household's calendar its lessons would bury everything else
    : allEntities(hass, hide).filter(e => ofDomain('calendar')(e) && !claimed.has(e.entity_id))
  // Lists, like calendars, belong to the household: picked ones in their order, else every visible one.
  // Admins get the page without lists too, to add the first one.
  const listsPage = !config.hide_domains?.includes('todo') && pageAllowed('lists')
  const todos = !listsPage ? []
    : config.todo_lists?.length ? favoriteEntities(hass, config.todo_lists).filter(ofDomain('todo'))
    : allEntities(hass, hide).filter(ofDomain('todo'))
  const hasLists = listsPage && (todos.length > 0 || (!!hass.user?.is_admin && !config.todo_lists?.length))
  // Music, like the lists, belongs to the house: Music Assistant's speakers and the Spotify accounts, wherever they stand.
  // Without Music Assistant there is no library to show, so no page.
  const musicPlayers = config.hide_domains?.includes('media_player') || !pageAllowed('music') ? [] : findMusicPlayers(hass, hide)
  const hasMusic = musicPlayers.some(p => p.ma)
  const navItems: NavItem[] = [
    { path: 'home', icon: 'mdi:home-outline', label: t(hass, 'home') },
    ...domainPages.map(p => ({ path: p.path, icon: p.icon, label: p.title })),
    ...(hasMusic ? [{ path: 'music', icon: 'mdi:music', label: t(hass, 'music') }] : []),
    ...(calendars.length ? [{ path: 'calendar', icon: 'mdi:calendar-month-outline', label: t(hass, 'calendar') }] : []),
    ...(hasLists ? [{ path: 'lists', icon: 'mdi:clipboard-list-outline', label: t(hass, 'todos') }] : []),
    ...(hasEnergy ? [{ path: 'energy', icon: 'mdi:lightning-bolt-outline', label: t(hass, 'energy') }] : []),
    // Admins reach maintenance from the bar; others through the battery and unavailable chips
    ...(hasMaintenance && hass.user?.is_admin ? [{ path: 'maintenance', icon: 'mdi:wrench-outline', label: t(hass, 'maintenance') }] : []),
  ]
  // The face sits with the nav bar, which is on every page; a user's own face wins over the dashboard's
  const faceConfig = faceFor(config, rule, personal)
  const face: FaceSettings | undefined = faceConfig ? {
    after: Math.max(0, Number(faceConfig.after ?? 120) || 0),
    style: faceConfig.style ?? 'clock',
    ...(weather ? { weather } : {}),
    ...(weatherSensors(hass, config.weather_sensors)?.temperature ? { temperature: weatherSensors(hass, config.weather_sensors)!.temperature } : {}),
    ...(calendars.length ? { calendars: calendars.map(e => e.entity_id) } : {}),
    ...(config.background_image?.trim() ? { image: config.background_image.trim() } : {}),
    // A slideshow from an album instead of the one background picture
    ...(faceConfig.album?.trim() ? {
      album: faceConfig.album.trim(),
      interval: Math.max(5, Number(faceConfig.interval ?? 30) || 30),
      shuffle: faceConfig.shuffle !== false,
    } : {}),
    // The screen goes dark a while into the face, on the wall tablet's app only
    ...(Number(faceConfig.screen_off) > 0 ? { screen_off: Number(faceConfig.screen_off) } : {}),
    // Washer, dryer, dishwasher: the face shows them while they run or wait to be emptied
    ...(appliances.length ? { appliances } : {}),
  } : undefined
  // Popups (the doorbell's camera and the door's buttons) open on every page, so the nav bar carries them like the face
  const popups = resolvePopups(hass, config.popups)
  // The quick search finds the shown rooms and what the dashboard shows of the house; the bar opens it on every page
  const search: SearchSettings | undefined = config.search === false ? undefined : {
    rooms: floors.flatMap(g => g.areas.map(a => ({
      id: a.area_id, name: a.name, ...(a.icon ? { icon: a.icon } : {}), ...(floors.length > 1 && g.floor ? { floor: g.floor.name } : {}),
    }))),
    ...(areaIds ? { areas: areaIds } : {}),
    ...(Object.values(hide).some(v => v?.length) ? { hide } : {}),
  }
  // Speakers open the dashboard's own player, and own rules put cards in place of HA's dialog; the bar carries them too
  const moreInfoRules = config.more_info && typeof config.more_info === 'object' && Object.keys(config.more_info).length ? config.more_info : undefined
  // Lights, thermostats, locks, vacuums, sensors and cameras open the dashboard's own windows, so it is always there
  const moreInfo: MoreInfoSettings = {
    players: musicPlayers, details: true, ...(cameraInfos.length ? { cameras: cameraInfos } : {}), ...(moreInfoRules ? { rules: moreInfoRules } : {}),
    ...(tvs.length ? { tvs, tv_apps: tvApps(config.tv_apps) } : {}),
  }
  // The good-night check and leaving home: the dashboard's rooms and filters, the night scene and the alarm;
  // their buttons open them from Home
  const night = config.good_night === false ? undefined : config.good_night ?? {}
  const leaveHome = config.leave_home !== false
  const goodNight: GoodNightSettings | undefined = night || leaveHome ? {
    ...(areaIds ? { areas: areaIds } : {}),
    ...(Object.values(hide).some(v => v?.length) ? { hide } : {}),
    ...(night?.scene ? { scene: night.scene } : {}),
    ...(night?.alarm ? { alarm: night.alarm } : {}),
    ...(night?.alarm_mode ? { alarm_mode: night.alarm_mode } : {}),
    ...(appliances.length ? { appliances } : {}),
    ...(night ? {} : { night: false }),
    ...(leaveHome ? { leave: true } : {}),
  } : undefined
  const announce = config.hide_domains?.includes('media_player') ? undefined : announceSettings(hass, config.announce, hide)
  const nav = fullWidth([{
    type: 'custom:ad-nav-bar', items: navItems.filter(i => !ownHidden.has(i.path)), position, ...(config.ha_colors === false ? { ha_colors: false } : {}),
    ...(face ? { face } : {}), ...(popups.length ? { popups } : {}), ...(search ? { search } : {}), more_info: moreInfo,
    ...(goodNight ? { good_night: goodNight } : {}), ...look,
  }])
  // The nav card also reserves room for the floating bar, so it goes where the bar sits
  const withNav = (sections: Section[]) => position === 'top' ? [nav, ...sections] : [...sections, nav]
  const has = (path: string) => domainPages.some(p => p.path === path) && !ownHidden.has(path) ? path : undefined
  const scopeOpts = { ...hideOpts, ...(areaIds ? { areas: areaIds } : {}), ...look }
  const subview = (path: string, title: string, icon: string, sections: Section[]): View => ({
    type: 'sections', title, path, icon, subview: true, back_path: `/${dashboardPath()}/home`, max_columns: MAX_COLUMNS,
    sections: withNav([fullWidth([{ type: 'custom:ad-header', variant: 'page', title, ...look }]), ...sections]),
  })

  // Two cards share one row where there is room; a single card stands on its own
  const side = (cards: Card[], options: { widths?: number[]; align?: 'center' } = {}): Card[] =>
    cards.length > 1 ? [{ type: 'custom:ad-row', cards, ...options, ...look }] : cards

  const favoritesSection = (cards: Card[], inRoom = false): Section[] => cards.length ? [{
    type: 'grid',
    column_span: inRoom ? 1 : MAX_COLUMNS,
    cards: [{ type: 'custom:ad-group-heading', title: t(hass, 'favorites'), icon: 'mdi:star-outline', entities: [], ...look }, ...cards],
  }] : []
  const schoolCard = (school: School, full = false): Card => ({
    type: 'custom:ad-school', school, ...(full ? { full: true } : school.area ? { path: areaPath(school.area) } : {}), ...look,
  })
  const roomCard = (area: (typeof areas)[number]): Card =>
    ({ type: 'custom:ad-room-card', area: area.area_id, path: areaPath(area.area_id), ...(config.room_pictures === false ? { pictures: false } : {}), ...(config.room_cameras === false ? { cameras: false } : {}),
      ...(isRoomKind(config.rooms?.[area.area_id]?.card_picture) ? { picture: config.rooms![area.area_id]!.card_picture } : {}), ...hideOpts, ...look })
  // On Home the favorites in the user's order: devices as tiles, rooms as room cards
  const homeFavorites = (config.favorites ?? []).flatMap((id): Card[] => {
    if (isRoomFavorite(id)) {
      const area = areas.find(a => a.area_id === id)
      return area ? [roomCard(area)] : []
    }
    const entity = favorites.find(e => e.entity_id === id)
    return entity ? [tile(entity)] : []
  })
  // A room's devices with a card of their own, and its groups of tiles in the order the room's settings give
  const roomParts = (area: (typeof areas)[number]) => {
    const free = areaEntities(hass, area.area_id, hide).filter(e => !claimed.has(e.entity_id))
    // Devices with many settings as one card each; their entities leave the groups
    const devices = config.device_cards === false ? [] : findDeviceCards(hass, area.area_id, free, claimedDevices)
    const inDevice = new Set(devices.flatMap(d => d.entities))
    return { devices, groups: arrangeRoom(groupEntities(free.filter(e => !inDevice.has(e.entity_id))), config.rooms?.[area.area_id]) }
  }
  // What "Arrange" on the room page moves: the groups with their tiles, as the page shows them
  const arranged = (area: (typeof areas)[number]) =>
    roomParts(area).groups.map(([key, entities]): [GroupKey, string[]] => [key, entities.map(e => e.entity_id)])
  const roomSections = (area: (typeof areas)[number]): Section[] => {
    const room = config.rooms?.[area.area_id] ?? {}
    // Own cards are plain Lovelace configs, passed through untouched
    const own = (slot: CardSlot) => room.cards?.[slot] ?? []
    // The TV leads the room's media, before the speakers; a room with a TV and nothing else to play gets the group for it
    const tvCards: Card[] = tvs.filter(tv => tv.area === area.area_id).map(tv => ({ type: 'custom:ad-tv', tv, apps: tvApps(config.tv_apps), ...look }))
    const { devices, groups } = roomParts(area)
    const ownAppliances = appliances.filter(a => a.area === area.area_id)
    if (tvCards.length && !groups.some(([key]) => key === 'media') && !room.hide_groups?.includes('media')) {
      const at = groups.findIndex(([key]) => GROUP_ORDER.indexOf(key) > GROUP_ORDER.indexOf('media'))
      groups.splice(at < 0 ? groups.length : at, 0, ['media', []])
    }
    return [
      ...ownSections(own('top')),
      ...favoritesSection(favorites.filter(e => entityAreaId(hass, e.entity_id) === area.area_id).map(e => tile(e, area.name)), true),
      // A pupil's day: every lesson, cancelled and changed ones marked
      ...schools.filter(s => s.area === area.area_id).map((s): Section => ({
        type: 'grid',
        cards: [{ type: 'custom:ad-group-heading', title: t(hass, 'timetable'), entities: [], ...look }, schoolCard(s, true)],
      })),
      ...cameraInfos.filter(c => c.area === area.area_id).map((c): Section => ({ type: 'grid', cards: [cameraCard(hass.states[c.entity]!, area.name, c.name)] })),
      ...presences.filter(p => p.area === area.area_id).map((presence): Section => ({
        type: 'grid',
        cards: [{ type: 'custom:ad-area-presence', presence, ...look }],
      })),
      ...(satellites.some(s => s.area === area.area_id) ? [{
        type: 'grid' as const,
        cards: [
          { type: 'custom:ad-group-heading', title: t(hass, 'satellites'), icon: 'mdi:microphone-message', entities: [], ...look },
          ...satellites.filter(s => s.area === area.area_id).map(satellite => ({ type: 'custom:ad-satellite', satellite, area_name: area.name, ...look })),
        ],
      }] : []),
      ...(ownAppliances.length || devices.length ? [{
        type: 'grid' as const,
        cards: [
          { type: 'custom:ad-group-heading', title: t(hass, 'appliances'), entities: [], ...look },
          ...ownAppliances.map(a => applianceCard(a)),
          ...devices.map(device => ({ type: 'custom:ad-device', device, area_name: area.name, ...look })),
        ],
      }] : []),
      ...groups.map(([key, entities]): Section => ({
        type: 'grid',
        // Scenes and scripts as the row of buttons Home has, with when each last ran
        cards: key === 'scene' || key === 'timer'
          ? [groupHeading(t(hass, `group.${key}`), []), { type: key === 'scene' ? 'custom:ad-scenes' : 'custom:ad-timers', entities: entities.map(e => e.entity_id), ...look }, ...own(key)]
          : [groupHeading(t(hass, `group.${key}`), entities), ...(key === 'media' ? tvCards : []), ...entities.map(e => tile(e, area.name)), ...own(key)],
      })),
      ...ownSections(own('bottom')),
    ]
  }
  const singleRoom = scoped && areas.length === 1 ? areas[0] : undefined

  // Without a title of its own, the name given under Settings → Dashboards, as HA's own dashboards do.
  // HA's header shows the first view's title when it is the only top-level one, so Home carries it too.
  const title = config.title || dashboardTitle(hass) || t(hass, 'home')
  const home: View = {
    type: 'sections',
    title,
    path: 'home',
    icon: 'mdi:home-outline',
    max_columns: MAX_COLUMNS,
    sections: withNav([
      fullWidth([
        { type: 'custom:ad-header', variant: 'home', ...(weather ? { weather: false } : {}), ...(allowPersonal ? { settings: 'settings' } : {}), ...look },
        {
          type: 'custom:ad-status-bar', ...scopeOpts, ...outsideOpts,
          // Cancelled and changed lessons as chips of their own
          ...(schools.length && !hiddenChips.includes('school') ? { schools } : {}), ...chipOpts,
          ...(events ? { events } : {}),
          links: {
            lights: has('lights'), openings: has('security'), unlocked: has('security'), heating: has('climate'),
            battery: hasMaintenance ? 'maintenance' : undefined, unavailable: hasMaintenance ? 'maintenance' : undefined,
          },
        },
        // On wide screens two to a row, so the rooms come into view sooner: weather beside inside and power,
        // now playing beside the scenes. Phones stack them.
        ...side([
          ...(weather ? [{
            type: 'custom:ad-weather', entity: weather, ...(config.weather_warnings?.length ? { warnings: config.weather_warnings } : {}),
            ...(weatherSensors(hass, config.weather_sensors) ? { sensors: weatherSensors(hass, config.weather_sensors) } : {}),
            ...(config.forecast_days !== undefined ? { days: config.forecast_days } : {}),
            ...(config.forecast_hours !== undefined ? { hours: config.forecast_hours } : {}), ...look,
          }] : []),
          ...(showClimate || hasEnergy ? [{
            type: 'custom:ad-house-info', areas: indoor.map(a => a.area_id), ...(outsideTile.length ? { outdoor: outsideTile } : {}), ...hideOpts, ...look,
            ...sourceOpts, ...skipOpts, ...(meters.length ? { meters } : {}), ...(config.energy_limits ? { limits: config.energy_limits } : {}), links: { climate: has('climate'), energy: hasEnergy && !ownHidden.has('energy') ? 'energy' : undefined },
          }] : []),
        ], { widths: [2, 1] }),
        // Now playing hides itself while nothing plays
        ...side([
          { type: 'custom:ad-now-playing', ...scopeOpts },
          // The night scene is behind the good-night button, which leads the row
          ...(scenes.length || goodNight ? [{
            type: 'custom:ad-scenes', entities: scenes.map(e => e.entity_id).filter(id => id !== goodNight?.scene),
            ...(goodNight ? { good_night: goodNight } : {}), ...look,
          }] : []),
        ], { align: 'center' }),
        // Announcements on the speakers picked, when there is a voice and something to speak on
        ...(announce ? [{ type: 'custom:ad-announce', announce, ...look }] : []),
        // Each shows only while its appliance runs, waits to be emptied or needs someone
        ...appliances.map(a => applianceCard(a, true)),
        // The children's school day side by side: what's on now, or when school starts next time
        ...(config.school_home === false ? [] : side(schools.map(s => schoolCard(s)))),
      ]),
      ...(singleRoom ? [] : favoritesSection(homeFavorites)),
      // One room: its content right on the home page instead of a single room card
      ...(singleRoom ? roomSections(singleRoom) : []),
      // Floors as tabs: one floor at a time across the page
      ...(!singleRoom && config.floor_tabs && floors.length > 1 ? [fullWidth([{
        type: 'custom:ad-floor-tabs', ...look,
        ...(config.floor_start && floorTabs.some(f => f.id === config.floor_start) ? { start: config.floor_start } : {}),
        floors: floors.map(group => ({
          id: group.floor?.floor_id ?? NO_FLOOR, name: group.floor?.name ?? t(hass, 'other_rooms'),
          icon: group.floor ? group.floor.icon || floorIcon(group.floor.level) : 'mdi:home-outline',
          rooms: group.areas.map(roomCard),
        })),
      }])] : []),
      // Span 2: room cards (6 columns) sit 4-up on wide screens and 2-up on phones
      ...(singleRoom || (config.floor_tabs && floors.length > 1) ? [] : floors).map((group): Section => ({
        type: 'grid',
        column_span: 2,
        cards: [
          heading(group.floor?.name ?? (floors.length > 1 ? t(hass, 'other_rooms') : t(hass, 'rooms'))),
          ...group.areas.map(roomCard),
        ],
      })),
    ]),
  }

  // Admins also see HA itself: the server, repairs, failing integrations, the log, backups and updates.
  // HA answers these websocket calls for admins only, so others keep batteries and unavailable devices.
  const isAdmin = !!hass.user?.is_admin
  // The server's load runs across the page, the short blocks (backups, repairs, integrations, updates) share a row,
  // batteries and unavailable devices take half each, and the long log runs across at the end. HA packs sections
  // densely, so with two, three or four columns at most one column stays empty
  const system = (source: string, title: string, icon: string, span = 1): Section =>
    ({ type: 'grid', column_span: span, cards: [heading(title, icon), { type: 'custom:ad-system', source, ...look }] })
  const maintenanceView = subview('maintenance', t(hass, 'maintenance'), 'mdi:wrench-outline', [
    ...(isAdmin ? [
      system('health', t(hass, 'sys.system'), 'mdi:server-outline', MAX_COLUMNS),
      system('backup', t(hass, 'sys.backups'), 'mdi:backup-restore'),
      system('repairs', t(hass, 'sys.repairs'), 'mdi:auto-fix'),
      system('integrations', t(hass, 'sys.integrations'), 'mdi:puzzle-outline'),
      { type: 'grid' as const, column_span: 1, cards: [heading(t(hass, 'updates'), 'mdi:package-up'), { type: 'custom:ad-maintenance-list', source: 'updates', ...scopeOpts }] },
    ] : []),
    { type: 'grid', column_span: 2, cards: [heading(t(hass, 'batteries'), 'mdi:battery-50'), { type: 'custom:ad-maintenance-list', source: 'battery', ...scopeOpts }] },
    { type: 'grid', column_span: 2, cards: [heading(t(hass, 'status.unavailable'), 'mdi:lan-disconnect'), { type: 'custom:ad-maintenance-list', source: 'unavailable', ...scopeOpts }] },
    // Printers only where one reports its cartridges, across the page so several sit side by side
    ...(printers(hass, areaIds, hideOpts.hide_labels, hideOpts.hide_entities).length
      ? [{ type: 'grid' as const, column_span: MAX_COLUMNS, cards: [heading(t(hass, 'printers'), 'mdi:printer-outline'), { type: 'custom:ad-printers', ...scopeOpts }] }] : []),
    ...(isAdmin ? [system('log', t(hass, 'sys.log'), 'mdi:text-box-search-outline', MAX_COLUMNS)] : []),
  ])

  // Who has which calendar, for a day with a column per person; the children's timetables count as theirs
  const calendarPeople = calendars.length ? peopleCalendars(
    hass, allEntities(hass, { ...hide, domains: undefined }).filter(ofDomain('person')).map(e => e.entity_id),
    calendars.map(e => e.entity_id), schools, config.calendar_people,
  ) : []
  const calendarView = subview('calendar', t(hass, 'calendar'), 'mdi:calendar-month-outline', [
    fullWidth([{
      type: 'custom:ad-calendar', entities: calendars.map(e => e.entity_id), ...(config.calendar_edit === false ? { edit: false } : {}),
      ...(calendarPeople.length ? { people: calendarPeople } : {}), ...look,
    }]),
  ])

  // One card for all lists, so one added or deleted on the page shows without reloading
  const listsView = subview('lists', t(hass, 'todos'), 'mdi:clipboard-list-outline', [
    fullWidth([{ type: 'custom:ad-lists', ...(config.todo_lists?.length ? { entities: todos.map(e => e.entity_id) } : hideOpts), ...look }]),
  ])

  const musicView = subview('music', t(hass, 'music'), 'mdi:music', [
    fullWidth([{
      type: 'custom:ad-music', players: musicPlayers, nav_position: position, ...look,
      // A Sonos or Cast speaker lists every Spotify account in its media browser, even while nothing plays
      ...(musicPlayers.some(p => p.spotify) ? { spotify_browsers: findSpotifyBrowsers(hass) } : {}),
    }]),
  ])

  // The user's own settings: what the dashboard has set is the starting point, and what "reset" goes back to
  const settingsView = subview('settings', t(hass, 'settings'), 'mdi:cog-outline', [
    fullWidth([{
      type: 'custom:ad-settings', dashboard: dashboardPath(), ...look,
      base: {
        theme: baseConfig.theme ?? 'auto', look: baseConfig.look ?? 'harmony', glass: !!baseConfig.glass, room_pictures: baseConfig.room_pictures !== false, room_cameras: baseConfig.room_cameras !== false, primary_color: isHexColor(baseConfig.primary_color) ? baseConfig.primary_color : undefined,
        nav_position: baseConfig.nav_position ?? 'bottom', face: faceFor(baseConfig, rule) ?? false, favorites: baseConfig.favorites ?? [],
        floor_tabs: !!baseConfig.floor_tabs, page_floors: baseConfig.page_floors !== false, ...(baseConfig.floor_start ? { floor_start: baseConfig.floor_start } : {}),
      },
      pages: navItems.filter(i => i.path !== 'home').map(({ path, icon, label }) => ({ path, icon, label })),
      ...(rule?.face === false ? { face_locked: true } : {}),
      ...(areaIds ? { areas: areaIds } : {}), ...hideOpts,
      rooms: areas.map(a => a.area_id),
      ...(floors.length > 1 ? { floors: floorTabs } : {}),
    }]),
  ])

  // The pages' groups: the floors with their names, or with page_floors: false only the rooms, in two halves
  // side by side so a wide screen still fills up. Pages with today's changes beside them join the halves again.
  const pageGroups = (has: (area: AreaRegistryEntry) => boolean): { title?: string; areas: AreaRegistryEntry[] }[] => {
    if (config.page_floors !== false) return floors.map(g => ({ title: g.floor?.name ?? t(hass, 'other_rooms'), areas: g.areas.filter(has) }))
    const list = areas.filter(has)
    const half = Math.ceil(list.length / 2)
    return [{ areas: list.slice(0, half) }, { areas: list.slice(half) }]
  }
  // A page with an index beside its rooms: by floor, or all rooms in one list
  const indexGroups = (has: (area: AreaRegistryEntry) => boolean): { title?: string; areas: AreaRegistryEntry[] }[] =>
    (config.page_floors !== false ? floors.map(g => ({ title: g.floor?.name ?? t(hass, 'other_rooms'), areas: g.areas.filter(has) })) : [{ areas: areas.filter(has) }])
      .filter(g => g.areas.length)
  const titled = (title: string | undefined, cards: Card[]) => (cards.length && title ? [heading(title), ...cards] : cards)

  // Energy: the house, then per floor each room's sensors, a graph of them behind a button
  const powerOpts = { ...hideOpts, ...skipOpts, ...look }
  const energyRooms = indexGroups(area => areaEntities(hass, area.area_id, hide).some(consumer)).map(group => ({
    title: group.title,
    rooms: group.areas.map(area => {
      const sensors = areaEntities(hass, area.area_id, hide).filter(consumer).map(e => e.entity_id)
      return {
        id: area.area_id, name: area.name, ...(area.icon ? { icon: area.icon } : {}), badge: sensors,
        cards: [{ type: 'custom:ad-power', variant: 'room', areas: [area.area_id], wide: true, ...sourceOpts, ...powerOpts }],
        // The history graph needs no long-term statistics; the legend grows with the sensors, the plot keeps about four rows
        fold: [{ type: 'custom:ad-history', entities: sensors, ...look, grid_options: { columns: 'full', rows: Math.min(10, 4 + Math.ceil(sensors.length / 2)) } }],
      }
    }),
  }))
  const energyView = subview('energy', t(hass, 'energy'), 'mdi:lightning-bolt-outline', [
    // The house sum spans the whole page, however many columns the floors below get
    ...(hasPower ? [fullWidth([{ type: 'custom:ad-power', variant: 'house', areas: indoor.map(a => a.area_id), ...sourceOpts, ...powerOpts }])] : []),
    // Gas and water side by side: today, this month, the cost, the flow and the last day per hour
    ...(meters.length ? [fullWidth([heading(t(hass, 'meter.heading'), 'mdi:gauge'), { type: 'custom:ad-meters', meters, ...look }])] : []),
    // The rooms beside an index of them, each with its watts; the graphs stay folded until opened
    ...(energyRooms.length ? [fullWidth([{
      type: 'custom:ad-room-index', groups: energyRooms, badge: 'power', fold_label: 'index.history', nav_position: position, ...look,
    }])] : []),
  ])

  const roomViews: View[] = areas.map(area => {
    const room = config.rooms?.[area.area_id]
    // The room card's picture behind the page when asked for: the chosen one, the area's photo or one of its kind
    const cardImage = (room?.card_background ?? config.room_backgrounds) && config.room_pictures !== false
      ? (isRoomKind(room?.card_picture) ? PICTURES[room.card_picture] : area.picture || defaultRoomPicture(area)) : undefined
    const roomImage = room?.background_image?.trim() || cardImage
    return {
      type: 'sections',
      title: area.name,
      path: areaPath(area.area_id),
      icon: area.icon ?? undefined,
      ...(roomImage ? { background: imageBackground(roomImage, config.theme) } : {}),
      subview: true,
      back_path: `/${dashboardPath()}/home`,
      max_columns: MAX_COLUMNS,
      sections: withNav([
        fullWidth([
          {
            type: 'custom:ad-room-header', area: area.area_id, ...hideOpts, ...look,
            ...(allowPersonal ? { arrange: { dashboard: dashboardPath(), groups: arranged(area) } } : {}),
          },
          // The home page's chips, counted for this room only
          {
            type: 'custom:ad-status-bar', ...hideOpts, areas: [area.area_id], people: false, presence: true, ...look, ...chipOpts, ...roomEvents(area.area_id), ...outsideOpts,
            ...(schools.some(s => s.area === area.area_id) && !hiddenChips.includes('school') ? { schools: schools.filter(s => s.area === area.area_id) } : {}),
          },
        ]),
        ...roomSections(area),
      ]),
    }
  })

  // A room's shown entities as a set, built once for all domain pages
  const roomSets = new Map<string, Set<HassEntity>>()
  const roomSet = (areaId: string) => {
    let set = roomSets.get(areaId)
    if (!set) roomSets.set(areaId, (set = new Set(areaEntities(hass, areaId, hide))))
    return set
  }
  const domainViews: View[] = domainPages.map(page => {
    const inArea = (areaId: string) => {
      const here = roomSet(areaId)
      return page.entities.filter(e => here.has(e))
    }
    // A room: its heading leading to the room page, with the control for all of it, and its tiles
    const roomCards = (area: AreaRegistryEntry, entities: HassEntity[]): Card[] => {
      const roomHeading = { icon: area.icon ?? undefined, path: areaPath(area.area_id), sub: true }
      const tiles = (list: HassEntity[]) => list.map(e => tile(e, area.name))
      const kinds = page.split ? [...new Set(entities.map(page.split))] : []
      if (kinds.length < 2) return [groupHeading(area.name, entities, roomHeading), ...tiles(entities)]
      // Several kinds in one room: the room heading only names it, each kind brings its own control
      return [
        groupHeading(area.name, [], roomHeading),
        ...kinds.flatMap(kind => {
          const ofKind = entities.filter(e => page.split!(e) === kind)
          return [groupHeading(t(hass, `group.${kind}` as Key), ofKind, { minor: true }), ...tiles(ofKind)]
        }),
      ]
    }
    const hasHere = (area: AreaRegistryEntry) => inArea(area.area_id).length > 0
    // One section per floor (or half of the rooms) with a subtitle per room, so single-entity rooms don't each fill a section
    const floorSections: Section[] = 'indexed' in page && page.indexed ? [{
      type: 'grid' as const,
      column_span: 2,
      cards: [{
        type: 'custom:ad-room-index', nav_position: position, ...look,
        ...('badge' in page && page.badge === 'on' ? { badge: 'on', count_label: page.count_label } : { badge: 'open' }),
        groups: indexGroups(hasHere).map(group => ({
          title: group.title,
          rooms: group.areas.map(area => {
            const entities = inArea(area.area_id)
            return {
              id: area.area_id, name: area.name, ...(area.icon ? { icon: area.icon } : {}),
              badge: entities.filter(page.counts ?? (() => true)).map(e => e.entity_id), cards: roomCards(area, entities),
            }
          }),
        })),
      }],
    }] : pageGroups(hasHere).map(group => ({
      type: 'grid' as const,
      column_span: 2,
      cards: titled(group.title, group.areas.flatMap(area => roomCards(area, inArea(area.area_id)))),
    })).filter(section => section.cards.length)
    const placed = new Set(areas.flatMap(area => inArea(area.area_id)))
    const rest = page.entities.filter(e => !placed.has(e))
    // A page that lays out its rooms itself gets them by floor in one card
    const roomGroups = () => pageGroups(area => inArea(area.area_id).length > 0)
      .map(group => ({ title: group.title, rooms: group.areas.map(area => ({ area, entities: inArea(area.area_id) })) }))
    const before = 'before' in page && page.before ? page.before(page.entities) : []
    const content: Section[] = page.whole ? [fullWidth(page.whole())] : [
      ...(before.length ? [fullWidth(before)] : []),
      ...('roomsCard' in page && page.roomsCard ? [fullWidth([page.roomsCard(roomGroups())])] : floorSections),
      ...(rest.length ? [{ type: 'grid' as const, column_span: 2, cards: [heading(t(hass, 'other_rooms')), ...rest.map(e => tile(e))] }] : []),
      ...('after' in page && page.after ? page.after() : []),
    ]
    // With today's changes beside them, the floors go into one section two columns wide and the list takes the third.
    // Phones stack them: the tiles first, the list beneath.
    const withActivity = 'activity' in page && page.activity && !page.whole
    const sections: Section[] = withActivity ? [
      { type: 'grid', column_span: 2, cards: content.flatMap(section => section.cards) },
      { type: 'grid', column_span: 1, cards: [{ type: 'custom:ad-activity', entities: page.entities.map(e => e.entity_id), nav_position: position, ...look }] },
    ] : content
    // Subviews like the rooms: with only Home as a top-level view HA shows no tab bar,
    // and the nav bar is the one navigation
    return {
      type: 'sections',
      title: page.title,
      path: page.path,
      icon: page.icon,
      subview: true,
      back_path: `/${dashboardPath()}/home`,
      max_columns: withActivity ? 3 : MAX_COLUMNS,
      sections: withNav([
        fullWidth([{
          type: 'custom:ad-header', variant: 'page', title: page.title, ...look,
          entities: page.entities.filter(page.counts ?? (() => true)).map(e => e.entity_id),
          ...(page.count_label ? { count_label: page.count_label } : {}),
          ...(page.action ? { action: page.action } : {}),
        }]),
        ...sections,
      ]),
    }
  })

  const background = config.background_image?.trim() ? imageBackground(config.background_image, config.theme)
    : lookBackground(look)
  // Own cards (pages: <page>: cards: top/bottom) go below the page's header and at its end, like a room's
  const withOwnCards = (view: View): View => {
    const page = config.pages?.[String(view.path) as OwnCardsPage]
    // A page's own picture (pages: music: background_image) replaces the dashboard's, like a room's
    // home_background: the bundled house behind Home, unless a picture of the user's own is set
    // page_backgrounds: each page's bundled picture behind it, on the same terms
    const hasImage = !!config.background_image?.trim()
    const path = String(view.path)
    const stock = hasImage ? undefined
      : path === 'home' ? (config.home_background ? HOME_PICTURE : undefined)
      : config.page_backgrounds && path in PAGE_PICTURES ? PAGE_PICTURES[path as PagePath] : undefined
    const image = page?.background_image?.trim() || stock
    if (image) view = { ...view, background: imageBackground(image, config.theme) }
    const cards = page?.cards
    if (!cards?.top?.length && !cards?.bottom?.length) return view
    const sections = [...(view.sections as Section[])]
    const navAt = sections.findIndex(s => s.cards.some(c => c.type === 'custom:ad-nav-bar'))
    const navTop = navAt === 0
    // Two columns wide, like the lists on the pages: two cards side by side on a wide screen
    const own = (list?: Card[]) => ownSections(list, 2)
    const headerAt = navTop ? 1 : 0
    sections.splice(headerAt + 1, 0, ...own(cards.top))
    const end = navTop ? sections.length : sections.length - 1
    sections.splice(end, 0, ...own(cards.bottom))
    return { ...view, sections }
  }
  // HA's own heading card can't take the paper look, so paper draws its headings with ours, same text, icon and link
  const paperHeading = (card: Card): Card => {
    if (card.type !== 'heading') return card
    const link = (card.tap_action as { navigation_path?: string } | undefined)?.navigation_path
    return {
      type: 'custom:ad-group-heading', title: card.heading, entities: [],
      ...(card.icon ? { icon: card.icon } : {}),
      ...(link ? { path: link.split('/').slice(2).join('/') } : {}),
      ...(card.heading_style === 'subtitle' ? { sub: true } : {}),
      ...look,
    }
  }
  const paperHeadings = (view: View): View => look.look !== 'paper' || !Array.isArray(view.sections) ? view
    : { ...view, sections: (view.sections as Section[]).map(s => ({ ...s, cards: s.cards.map(paperHeading) })) }
  const views = [home, ...domainViews, ...(hasMusic ? [musicView] : []), ...(calendars.length ? [calendarView] : []), ...(hasLists ? [listsView] : []), ...(hasEnergy ? [energyView] : []), ...(hasMaintenance ? [maintenanceView] : []), ...(allowPersonal ? [settingsView] : []), ...roomViews]
    .filter(view => !ownHidden.has(String(view.path)))
    .map(paperHeadings)
    .map(withOwnCards)
  return {
    title,
    // kiosk-mode reads its options from the generated dashboard, not from the strategy, so they go along unchanged
    ...(rawConfig.kiosk_mode ? { kiosk_mode: rawConfig.kiosk_mode } : {}),
    // A room's or a page's own picture stays on its page
    views: background ? views.map((view): View => (view.background ? view : { ...view, background })) : views,
  }
}
