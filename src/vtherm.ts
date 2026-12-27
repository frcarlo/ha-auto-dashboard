// Versatile Thermostat (HACS integration versatile_thermostat): a climate entity that regulates other thermostats,
// valves or switches. Its own attributes carry the presets, the regulation and the window state; only the
// follow switch ("follow underlying temp change", since version 12 from a plugin) is an entity of its own on the same device.
import type { HassEntity, HomeAssistant } from './types'
import { isOrphaned } from './model'

export interface VthermPreset {
  mode: string
  temp?: number
}

export interface Vtherm {
  device?: string
  presets: VthermPreset[]
  preset?: string
  /** What an over_climate VTherm sends to the thermostat beneath it to reach the target sooner */
  regulated?: number
  /** How far it opens the valve, in %, when it drives the valve itself (over_valve, or direct valve control) */
  valve?: number
  /** °/h, rising or falling */
  slope?: number
  /** Only when a window sensor or the automatic window detection is set up */
  window?: 'open' | 'closed'
  safety: boolean
  /** switch.*_follow_underlying_temp_change or *_follow_device_changes: a target set on the thermostat beneath is taken over */
  follow?: string
}

/**
 * The follow switch: VTherm's own up to version 11, the plugin vtherm_follow_device_changes' since 12, which keeps
 * the old entity id when it takes an installation over and names new ones after its own key
 */
const FOLLOW = new Set(['follow_underlying_temp_change', 'follow_device_changes'])

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

export function isVtherm(hass: HomeAssistant, climate: HassEntity) {
  if (hass.entities[climate.entity_id]?.platform === 'versatile_thermostat') return true
  const a = climate.attributes
  return a.preset_temperatures !== undefined && a.ema_temp !== undefined
}

export function vthermOf(hass: HomeAssistant, climate: HassEntity): Vtherm | undefined {
  if (!isVtherm(hass, climate)) return undefined
  const a = climate.attributes
  const device = hass.entities[climate.entity_id]?.device_id ?? undefined
  const temps = (a.preset_temperatures ?? {}) as Record<string, unknown>
  const presets = ((a.preset_modes ?? []) as string[])
    .filter(mode => mode !== 'none')
    .map(mode => ({ mode, temp: num(temps[`${mode}_temp`]) }))
  const windowState = a.window_manager?.window_state ?? a.window_state
  const windowAuto = a.window_manager?.window_auto_state ?? a.window_auto_state
  const hasWindow = !!(a.is_window_configured || a.is_window_auto_configured)
  const follow = device
    ? Object.values(hass.entities).find(e => e.device_id === device && e.entity_id.startsWith('switch.') && !isOrphaned(hass, e.entity_id) &&
        (FOLLOW.has(e.translation_key ?? '') || [...FOLLOW].some(key => e.entity_id.endsWith(key))))?.entity_id
    : undefined
  return {
    device,
    presets,
    preset: a.preset_mode && a.preset_mode !== 'none' ? String(a.preset_mode) : undefined,
    regulated: a.is_over_climate ? num(a.regulated_target_temperature) : undefined,
    valve: num(a.valve_open_percent) ?? num((a.vtherm_over_climate_valve as { valve_regulation?: { valve_open_percent?: unknown } } | undefined)?.valve_regulation?.valve_open_percent),
    slope: num(a.specific_states?.temperature_slope) ?? num(a.temperature_slope),
    window: hasWindow ? (windowState === 'on' || windowAuto === 'on' ? 'open' : 'closed') : undefined,
    safety: (a.safety_manager?.safety_state ?? a.safety_state) === 'on',
    follow,
  }
}

/** The thermostats a Versatile Thermostat drives */
export function beneath(climate: HassEntity): string[] {
  const ids = (climate.attributes.vtherm_over_climate as { underlying_entities?: unknown } | undefined)?.underlying_entities
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string' && id.startsWith('climate.')) : []
}

/**
 * What a thermostat does. Two things a Versatile Thermostat does not say itself: switched off, it still reports idle,
 * and with the target reached it reports off although it is on. When it asks for heat but every thermostat beneath
 * says it is not heating, that is only requested. A thermostat that reports no action at all proves nothing.
 */
export function climateAction(hass: HomeAssistant, climate: HassEntity): string {
  const action = climate.attributes.hvac_action as string | undefined
  if (climate.state === 'off') return 'off'
  if (!action) return climate.state
  if (!isVtherm(hass, climate)) return action
  if (action === 'off') return 'idle'
  if (action !== 'heating') return action
  const below = beneath(climate).map(id => hass.states[id])
  const resting = below.length > 0 && below.every(e => e && (e.state === 'off' || ['idle', 'off'].includes(e.attributes.hvac_action as string)))
  return resting ? 'requested' : action
}
