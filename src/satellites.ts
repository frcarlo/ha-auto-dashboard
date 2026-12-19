// Voice satellites (an ESPHome speaker with a microphone, a Home Assistant Voice, a flashed Echo) as one card on
// their room page: what the assistant does, its player, its timers and its settings (wake word, assistant,
// sensitivity), instead of a player tile in Media and the rest nowhere, since settings are hidden on a room page.
import { deviceEntityIds, entityAreaId, allEntities } from './model'
import { domainOf } from './presentation'
import { maTwin } from './twins'
import type { HomeAssistant } from './types'

export interface Satellite {
  device: string
  area?: string
  /** The assist_satellite entity: idle, listening, processing, responding */
  satellite: string
  /** Its player, as the dashboard shows it (Music Assistant's when it has one) */
  player?: string
  /** Its timer list (`timer_list.*`) */
  timers?: string
  /** A switch that mutes the microphone, else a sensor that tells it */
  mute?: string
  /** What its settings window shows: its settings first, then its readings */
  settings: string[]
  /** Everything of the device the card stands for, to leave the room's groups */
  entities: string[]
}

/** What the settings window can operate */
const SETTINGS = new Set(['select', 'switch', 'number', 'button', 'input_select', 'input_number', 'input_boolean', 'text', 'time'])
const isMute = (id: string) => /mute|stumm/i.test(id)

export function findSatellites(hass: HomeAssistant, hide: { labels?: string[]; entities?: string[]; domains?: string[] } = {}, areaIds?: string[]): Satellite[] {
  if (hide.domains?.includes('assist_satellite')) return []
  const out: Satellite[] = []
  const seen = new Set<string>()
  for (const sat of allEntities(hass, hide, areaIds).filter(e => domainOf(e.entity_id) === 'assist_satellite')) {
    const device = hass.entities[sat.entity_id]?.device_id
    if (!device || seen.has(device)) continue
    seen.add(device)
    const ids = deviceEntityIds(hass, device).filter(id => {
      const entry = hass.entities[id]
      return entry && !entry.hidden && entry.entity_category !== 'diagnostic' && hass.states[id] && !hide.entities?.includes(id)
    })
    const native = ids.find(id => domainOf(id) === 'media_player')
    const ma = native ? maTwin(hass, native) : undefined
    const player = ma && hass.states[ma] ? ma : native
    const timers = ids.find(id => domainOf(id) === 'timer_list')
    const mute = ids.find(id => domainOf(id) === 'switch' && isMute(id)) ?? ids.find(id => domainOf(id) === 'binary_sensor' && isMute(id))
    const controls = ids.filter(id => SETTINGS.has(domainOf(id)))
    const readings = ids.filter(id => {
      const domain = domainOf(id)
      if (domain === 'binary_sensor') return true
      return domain === 'sensor' && hass.states[id]!.attributes.device_class !== 'timestamp'
    })
    out.push({
      device, satellite: sat.entity_id,
      ...(entityAreaId(hass, sat.entity_id) ? { area: entityAreaId(hass, sat.entity_id) } : {}),
      ...(player ? { player } : {}), ...(timers ? { timers } : {}), ...(mute ? { mute } : {}),
      settings: [...controls, ...readings],
      entities: [...ids, ...(ma ? [ma] : [])],
    })
  }
  return out
}
