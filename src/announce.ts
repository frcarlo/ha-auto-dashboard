// Announcements: a text read out on the speakers picked. Music Assistant's players get it with
// music_assistant.play_announcement, which pauses what plays and resumes it afterwards, at a volume of its own;
// other speakers (a tablet, a camera's speaker) get tts.speak at the volume they have.
import { allEntities, entityAreaId, type Hide } from './model'
import { isMusicAssistant, isMusicAssistantDashboard } from './music'
import { domainOf, entityName, shortName } from './presentation'
import type { HomeAssistant } from './types'

/** What the dashboard's config says about announcements; unset or false: off, true or settings: on */
export interface AnnounceConfig {
  /** The text-to-speech entity; unset = the first one HA has */
  tts?: string
  /** The speakers offered; unset = Music Assistant's players */
  speakers?: string[]
  /** Volume in percent for Music Assistant's players; unset = each player's own announcement volume */
  volume?: number
  /** Texts one tap fills in, e.g. "Essen ist fertig" */
  presets?: string[]
  /** Languages the text can be read out in, translated first, as codes ("es", "en"); unset = a few common ones, [] = none */
  languages?: string[]
  /** The AI task entity that translates; unset = the first one HA has. Without one there is no translation */
  ai_task?: string
}

export interface AnnounceSpeaker {
  entity: string
  name: string
  area?: string
  floor?: string
  /** A Music Assistant player: the announcement pauses and resumes its music */
  ma?: boolean
}

/** The card's settings, as the strategy hands them over */
export interface AnnounceSettings {
  tts: string
  speakers: AnnounceSpeaker[]
  volume?: number
  presets?: string[]
  /** Languages offered besides the text's own, and the AI task entity that translates into them */
  languages?: string[]
  ai_task?: string
}

/** Offered when the dashboard names none */
export const DEFAULT_LANGUAGES = ['en', 'es', 'it', 'fr']

/** What one announcement asks of HA */
export interface AnnounceCall {
  domain: string
  service: string
  data: Record<string, unknown>
  target: { entity_id: string | string[] }
}

/** The first text-to-speech entity, the cloud's and OpenAI's before Google Translate's robotic voice */
export function defaultTts(hass: HomeAssistant): string | undefined {
  const all = Object.keys(hass.states).filter(id => domainOf(id) === 'tts').sort()
  return all.find(id => !id.includes('google_translate') && !id.startsWith('tts.translate')) ?? all[0]
}

/**
 * The speakers on the card: the ones set, in that order, or Music Assistant's players. Each with its room and
 * floor; a name that only repeats its room goes by the room.
 */
export function announceSpeakers(hass: HomeAssistant, config: AnnounceConfig, hide: Hide = {}): AnnounceSpeaker[] {
  const ids = config.speakers?.length ? config.speakers.filter(id => hass.states[id])
    : allEntities(hass, hide).filter(e => domainOf(e.entity_id) === 'media_player' && isMusicAssistant(hass, e) && !isMusicAssistantDashboard(hass, e))
      .map(e => e.entity_id)
  return ids.map((id): AnnounceSpeaker => {
    const entity = hass.states[id]!
    const area = hass.areas[entityAreaId(hass, id) ?? '']
    const floor = area?.floor_id ? hass.floors?.[area.floor_id]?.name : undefined
    const name = entityName(entity).trim()
    return {
      entity: id, name: area ? shortName(name, area.name) : name,
      ...(area ? { area: area.name } : {}), ...(floor ? { floor } : {}), ...(isMusicAssistant(hass, entity) ? { ma: true } : {}),
    }
  })
}

/** The speakers by room, rooms by name, those without one last */
export function byRoom(speakers: AnnounceSpeaker[]): [string, AnnounceSpeaker[]][] {
  const rooms = new Map<string, AnnounceSpeaker[]>()
  for (const s of speakers) rooms.set(s.area ?? '', [...(rooms.get(s.area ?? '') ?? []), s])
  return [...rooms].sort(([a], [b]) => Number(!a) - Number(!b) || a.localeCompare(b))
}

/** The floors with speakers, for "whole floor" buttons; only worth it with two or more */
export function floorsOf(speakers: AnnounceSpeaker[]): string[] {
  const floors = [...new Set(speakers.map(s => s.floor).filter((f): f is string => !!f))]
  return floors.length > 1 ? floors : []
}

/** The calls for one announcement: one for all Music Assistant players, one for the others */
export function announceCalls(speakers: AnnounceSpeaker[], message: string, tts: string, volume?: number): AnnounceCall[] {
  const text = message.trim()
  if (!text || !speakers.length) return []
  const ma = speakers.filter(s => s.ma).map(s => s.entity)
  const other = speakers.filter(s => !s.ma).map(s => s.entity)
  return [
    ...(ma.length ? [{
      domain: 'music_assistant', service: 'play_announcement',
      data: { message: text, tts_entity_id: tts, ...(volume ? { announce_volume: Math.round(volume) } : {}) },
      target: { entity_id: ma },
    }] : []),
    ...(other.length ? [{
      domain: 'tts', service: 'speak',
      data: { message: text, media_player_entity_id: other, cache: true },
      target: { entity_id: tts },
    }] : []),
  ]
}

/** The card's settings, or undefined when there is nothing to speak with or on */
export function announceSettings(hass: HomeAssistant, config: AnnounceConfig | boolean | undefined, hide: Hide = {}): AnnounceSettings | undefined {
  // Off unless the dashboard asks for it
  if (!config) return undefined
  const own = config === true ? {} : config
  const tts = own.tts && hass.states[own.tts] ? own.tts : defaultTts(hass)
  const speakers = announceSpeakers(hass, own, hide)
  if (!tts || !speakers.length) return undefined
  const presets = (own.presets ?? []).map(p => p.trim()).filter(Boolean)
  const aiTask = own.ai_task && hass.states[own.ai_task] ? own.ai_task
    : Object.keys(hass.states).filter(id => domainOf(id) === 'ai_task').sort()[0]
  const languages = aiTask ? [...new Set((own.languages ?? DEFAULT_LANGUAGES).map(l => l.trim().toLowerCase()).filter(Boolean))] : []
  return {
    tts, speakers, ...(own.volume ? { volume: own.volume } : {}), ...(presets.length ? { presets } : {}),
    ...(aiTask && languages.length ? { languages, ai_task: aiTask } : {}),
  }
}

/** A language's name in the user's language, e.g. "es" → "Spanisch" */
export function languageName(code: string, uiLanguage = 'en'): string {
  try {
    const name = new Intl.DisplayNames([uiLanguage], { type: 'language' }).of(code)
    return name ? name.charAt(0).toLocaleUpperCase(uiLanguage) + name.slice(1) : code
  } catch {
    return code
  }
}

/** The websocket message asking the AI task to translate the text, nothing else, for reading out */
export function translateMessage(text: string, language: string, aiTask: string) {
  return {
    type: 'call_service', domain: 'ai_task', service: 'generate_data', return_response: true,
    service_data: {
      task_name: 'Announcement translation', entity_id: aiTask,
      instructions: `Translate the following announcement into ${languageName(language, 'en')} (${language}). `
        + 'It will be read out loud in a home, so keep it natural and spoken. Reply with the translation only, '
        + `no quotes, no notes.\n\n${text.trim()}`,
    },
  }
}

/** The translation in the AI task's answer, or undefined when it has none */
export function translationOf(result: unknown): string | undefined {
  const data = (result as { response?: { data?: unknown } } | undefined)?.response?.data
  const text = typeof data === 'string' ? data.trim().replace(/^["„“']+|["“”']+$/g, '').trim() : ''
  return text || undefined
}
