// Area Occupancy Detection (Hankanman's integration): per room a Bayesian guess whether someone is there. Its
// entities (status, probability, activity, threshold and some diagnostics) become one card on the room page
// instead of tiles scattered over Sensors, Presence and nowhere (the threshold is a config entity).
import { entityAreaId, type Hide } from './model'
import type { HomeAssistant } from './types'

export const AOD_PLATFORM = 'area_occupancy'

export interface AreaPresence {
  device: string
  area: string
  /** binary_sensor: occupied or not */
  status?: string
  /** sensor in %: how likely someone is there */
  probability?: string
  /** number in %: from which probability the room counts as occupied */
  threshold?: string
  /** sensor (enum): what the room is used for now, e.g. cooking */
  activity?: string
  /** Diagnostics shown small under the bar, those that are enabled */
  details: string[]
  /** Everything the card stands for, to leave the room's groups */
  entities: string[]
}

const DETAILS = ['activity_confidence', 'environmental_confidence', 'evidence', 'decay_status']

/** The rooms with an Area Occupancy device; floors and "All Areas" have no room and stay out */
export function findAreaPresence(hass: HomeAssistant, hide: Hide = {}, areaIds?: string[]): AreaPresence[] {
  const byDevice = new Map<string, AreaPresence>()
  for (const entry of Object.values(hass.entities)) {
    if (entry.platform !== AOD_PLATFORM || !entry.device_id || !hass.states[entry.entity_id]) continue
    const area = entityAreaId(hass, entry.entity_id)
    if (!area || (areaIds && !areaIds.includes(area)) || hide.entities?.includes(entry.entity_id)) continue
    if (entry.labels?.some(l => hide.labels?.includes(l))) continue
    const presence = byDevice.get(entry.device_id) ?? { device: entry.device_id, area, details: [], entities: [] }
    const key = entry.translation_key ?? ''
    if (key === 'occupancy_status') presence.status = entry.entity_id
    else if (key === 'occupancy_probability') presence.probability = entry.entity_id
    else if (key === 'threshold') presence.threshold = entry.entity_id
    else if (key === 'detected_activity') presence.activity = entry.entity_id
    else if (DETAILS.includes(key)) presence.details.push(entry.entity_id)
    presence.entities.push(entry.entity_id)
    byDevice.set(entry.device_id, presence)
  }
  return [...byDevice.values()]
    .filter(p => p.status || p.probability)
    .map(p => ({ ...p, details: p.details.sort((a, b) => DETAILS.indexOf(hass.entities[a]!.translation_key!) - DETAILS.indexOf(hass.entities[b]!.translation_key!)) }))
}

/** A probability or threshold in %, clamped; undefined when the state is no number */
export function percent(state: string | undefined): number | undefined {
  const n = Number(state)
  return state === undefined || state === '' || !Number.isFinite(n) ? undefined : Math.min(100, Math.max(0, n))
}

const ACTIVITY_ICONS: Record<string, string> = {
  unoccupied: 'mdi:home-outline', idle: 'mdi:account-outline', sleeping: 'mdi:sleep', napping: 'mdi:sleep',
  relaxing: 'mdi:sofa-outline', reading: 'mdi:book-open-variant', watching_tv: 'mdi:television', listening_to_music: 'mdi:music',
  gaming: 'mdi:gamepad-variant-outline', working: 'mdi:laptop', studying: 'mdi:school-outline', call: 'mdi:phone-outline',
  cooking: 'mdi:chef-hat', barbecue: 'mdi:grill-outline', eating: 'mdi:silverware-fork-knife', washing_up: 'mdi:dishwasher',
  showering: 'mdi:shower', bathing: 'mdi:bathtub-outline', using_the_toilet: 'mdi:toilet', getting_ready: 'mdi:mirror',
  guests: 'mdi:account-group-outline', socialising: 'mdi:account-group-outline', playing: 'mdi:toy-brick-outline',
  childcare: 'mdi:baby-face-outline', pets: 'mdi:paw', exercising: 'mdi:dumbbell', hobby: 'mdi:palette-outline',
  diy: 'mdi:hammer-wrench', gardening: 'mdi:flower-outline', car: 'mdi:car', cleaning: 'mdi:broom', tidying: 'mdi:broom',
  laundry: 'mdi:washing-machine', storage: 'mdi:archive-outline', passing_through: 'mdi:walk', arriving_or_leaving: 'mdi:door-open',
}

/** The icon for a detected activity; someone there doing something unknown is a person */
export const activityIcon = (activity: string | undefined, occupied: boolean) =>
  ACTIVITY_ICONS[activity ?? ''] ?? (occupied ? 'mdi:account' : 'mdi:home-outline')
