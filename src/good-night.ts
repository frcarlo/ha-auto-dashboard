// The good-night check: before the house goes to sleep, what is still on or open, each with the one tap that
// fixes it (a light off, a cover closed, a lock locked, music paused). Windows and doors are shown, as nobody
// can close them from here, and so are appliances still running. At the end the night scene runs and the alarm
// is armed, when the dashboard has them.
// Leaving home looks at the same things: everything goes off at once, after HA took a snapshot, so "Undo" puts
// the lights, music and covers back as they were.
import { appliancePhase, type Appliance } from './appliances'
import { allEntities, entityAreaId, groupOf, type Hide, withoutStations } from './model'
import { deviceClassOf, domainOf, entityName, OPENING_CLASSES } from './presentation'
import type { HassEntity, HomeAssistant } from './types'

export type AlarmMode = 'armed_home' | 'armed_night' | 'armed_away'

/** What the strategy hands the window and the button: the dashboard's rooms and filters, the scene and the alarm */
export interface GoodNightSettings {
  areas?: string[]
  hide?: Hide
  /** Runs last: a scene, a script, or a helper or switch turned on */
  scene?: string
  /** The alarm panel to arm; without one, the only panel in the dashboard's rooms */
  alarm?: string
  alarm_mode?: AlarmMode
  appliances?: Appliance[]
  /** false: no good-night button, only leaving home */
  night?: boolean
  /** The "Leave home" button beside it */
  leave?: boolean
}

export type CheckMode = 'night' | 'leave'

export type NightGroup = 'lights' | 'covers' | 'locks' | 'media' | 'openings' | 'appliances'

export interface NightFix {
  domain: string
  service: string
}

export interface NightItem {
  entity: string
  /** The tap that puts it right; windows, doors and appliances have none */
  fix?: NightFix
  area?: string
  /** A name of its own: an appliance, not its status sensor */
  name?: string
}

export interface NightSection {
  key: NightGroup
  items: NightItem[]
}

const UNLOCKED = ['unlocked', 'open', 'opening', 'unlocking', 'jammed']
const COVER_KINDS = ['shading', 'awning', 'opening', 'gate']
const RUNNING = ['running', 'delayed', 'paused']
/** media_player's TURN_OFF feature */
const MEDIA_TURN_OFF = 256

/** A group helper stands for its members, which show on their own */
const isGroup = (e: HassEntity) => Array.isArray(e.attributes.entity_id)

const nameOf = (i: NightItem, hass: HomeAssistant) => i.name ?? entityName(hass.states[i.entity])
const byName = (a: NightItem, b: NightItem, hass: HomeAssistant) =>
  (a.area ?? '').localeCompare(b.area ?? '') || nameOf(a, hass).localeCompare(nameOf(b, hass))

/** What is still on or open in the dashboard's rooms, by kind, the ones with a fix first */
export function nightCheck(hass: HomeAssistant, settings: GoodNightSettings): NightSection[] {
  const entities = allEntities(hass, settings.hide, settings.areas).filter(e => !isGroup(e))
  // A thermostat's own window detection and Versatile Thermostat's window state repeat a real window
  const thermostats = new Set(entities.filter(e => domainOf(e.entity_id) === 'climate').map(e => hass.entities[e.entity_id]?.device_id).filter(Boolean))
  const of = (domain: string) => entities.filter(e => domainOf(e.entity_id) === domain)
  const derived = (e: HassEntity) => {
    const entry = hass.entities[e.entity_id]
    return entry?.platform === 'versatile_thermostat' || (!!entry?.device_id && thermostats.has(entry.device_id))
  }
  const openCovers = of('cover').filter(e => COVER_KINDS.includes(groupOf(e) ?? '') && ['open', 'opening'].includes(e.state))
  const coverDevices = new Set(openCovers.map(e => hass.entities[e.entity_id]?.device_id).filter((d): d is string => !!d))
  const item = (e: HassEntity, fix?: NightFix): NightItem => ({ entity: e.entity_id, ...(fix ? { fix } : {}), area: hass.areas[entityAreaId(hass, e.entity_id) ?? '']?.name })

  const sections: NightSection[] = [
    { key: 'lights', items: of('light').filter(e => e.state === 'on').map(e => item(e, { domain: 'light', service: 'turn_off' })) },
    {
      key: 'covers',
      items: openCovers.map(e => item(e, { domain: 'cover', service: 'close_cover' })),
    },
    { key: 'locks', items: of('lock').filter(e => UNLOCKED.includes(e.state)).map(e => item(e, { domain: 'lock', service: 'lock' })) },
    {
      // Music pauses; a TV that is on goes off
      key: 'media',
      items: of('media_player').flatMap(e => e.state === 'playing' ? [item(e, { domain: 'media_player', service: 'media_pause' })]
        : e.state === 'on' && (Number(e.attributes.supported_features) & MEDIA_TURN_OFF) ? [item(e, { domain: 'media_player', service: 'turn_off' })] : []),
    },
    {
      // A gate's contact repeats the gate, which has its own row with "Close"
      key: 'openings',
      items: withoutStations(hass, of('binary_sensor')).filter(e => OPENING_CLASSES.includes(deviceClassOf(e) ?? '') && e.state === 'on' && !derived(e) && !coverDevices.has(hass.entities[e.entity_id]?.device_id ?? ''))
        .map(e => item(e)),
    },
    {
      key: 'appliances',
      items: (settings.appliances ?? []).filter(a => RUNNING.includes(appliancePhase(hass, a)))
        .map(a => ({ entity: a.status, name: a.name, area: hass.areas[a.area ?? '']?.name })),
    },
  ]
  return sections
    .map(s => ({ ...s, items: s.items.sort((a, b) => byName(a, b, hass)) }))
    .filter(s => s.items.length)
}

/** Everything the check found that one tap can put right */
export const nightFixes = (sections: NightSection[]) => sections.flatMap(s => s.items.filter(i => i.fix))

// alarm_control_panel's features
const ARM_HOME = 1
const ARM_AWAY = 2
const ARM_NIGHT = 4
const FEATURE: Record<AlarmMode, number> = { armed_home: ARM_HOME, armed_away: ARM_AWAY, armed_night: ARM_NIGHT }

export interface NightAlarm {
  entity: string
  mode: AlarmMode
  /** The panel wants its code to arm */
  code: boolean
  /** Armed already: nothing to do */
  armed: boolean
}

/**
 * The alarm the check arms: the one set, else the only panel in the dashboard's rooms. At night the night mode when
 * the panel has one, else home; never away, which would trip on the first trip downstairs. Leaving arms away.
 */
export function nightAlarm(hass: HomeAssistant, settings: GoodNightSettings, purpose: CheckMode = 'night'): NightAlarm | undefined {
  const panels = settings.alarm ? [settings.alarm]
    : allEntities(hass, settings.hide, settings.areas).filter(e => domainOf(e.entity_id) === 'alarm_control_panel').map(e => e.entity_id)
  const entity = panels.length === 1 ? hass.states[panels[0]!] : undefined
  if (!entity || ['unavailable', 'unknown'].includes(entity.state)) return undefined
  const features = Number(entity.attributes.supported_features) || 0
  // A panel that tells no features (older integrations) is taken to have home and away. Leaving arms away.
  const mode = purpose === 'leave' ? 'armed_away'
    : settings.alarm_mode ?? (!features ? 'armed_home' : features & ARM_NIGHT ? 'armed_night' : features & ARM_HOME ? 'armed_home' : undefined)
  if (!mode || (features && !(features & FEATURE[mode]))) return undefined
  return {
    entity: entity.entity_id,
    mode,
    code: entity.attributes.code_arm_required !== false && !!entity.attributes.code_format,
    armed: entity.state.startsWith('armed') || entity.state === 'arming',
  }
}

/** The service that arms the panel in that mode */
export const armService = (mode: AlarmMode) => `alarm_arm_${mode.slice('armed_'.length)}`

/** The scene HA keeps of the house as it was before leaving; "Undo" turns it on */
export const LEAVE_SCENE = 'scene.auto_dashboard_before_leaving'

/** What leaving switches, and so what the snapshot keeps: lights and what plays, the covers when they close too */
export function leaveTargets(sections: NightSection[], options: { covers: boolean; locks: boolean }): NightItem[] {
  return sections.filter(s => s.key === 'lights' || s.key === 'media' || (options.covers && s.key === 'covers') || (options.locks && s.key === 'locks'))
    .flatMap(s => s.items.filter(i => i.fix))
}

/**
 * The entities the snapshot keeps. Locks stay out: "Undo" must never unlock the door. The alarm stays out too;
 * disarming it wants its code.
 */
export const snapshotOf = (targets: NightItem[]) => targets.filter(i => i.fix?.domain !== 'lock').map(i => i.entity)
