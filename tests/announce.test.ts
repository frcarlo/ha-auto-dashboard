import { describe, expect, it } from 'vitest'
import { announceCalls, announceSettings, announceSpeakers, byRoom, defaultTts, floorsOf, languageName, translateMessage, translationOf } from '../src/announce'
import type { HomeAssistant } from '../src/types'

type Spec = { state?: string; attributes?: Record<string, unknown>; area?: string; platform?: string }

function hassWith(states: Record<string, Spec>): HomeAssistant {
  return {
    states: Object.fromEntries(Object.entries(states).map(([id, s]) => [id, { entity_id: id, state: s.state ?? 'idle', attributes: s.attributes ?? {} }])),
    entities: Object.fromEntries(Object.entries(states).map(([id, s]) => [id, { entity_id: id, area_id: s.area ?? null, ...(s.platform ? { platform: s.platform } : {}) }])),
    devices: {},
    areas: {
      wohnzimmer: { area_id: 'wohnzimmer', name: 'Wohnzimmer', floor_id: 'eg' },
      kuche: { area_id: 'kuche', name: 'Küche', floor_id: 'eg' },
      bad: { area_id: 'bad', name: 'Bad', floor_id: 'og' },
    },
    floors: { eg: { floor_id: 'eg', name: 'Erdgeschoss' }, og: { floor_id: 'og', name: 'Obergeschoss' } },
    themes: { darkMode: true }, language: 'de', callService: async () => undefined,
  } as unknown as HomeAssistant
}

const hass = hassWith({
  'media_player.nest_hub': { attributes: { friendly_name: 'Nest HUB', mass_player_type: 'player' }, area: 'wohnzimmer', platform: 'music_assistant' },
  'media_player.kuche': { attributes: { friendly_name: 'Küche', mass_player_type: 'player' }, area: 'kuche', platform: 'music_assistant' },
  'media_player.bad': { attributes: { friendly_name: 'Bad Lautsprecher', mass_player_type: 'player' }, area: 'bad', platform: 'music_assistant' },
  // The cast entity Music Assistant wraps, and a tablet that is no MA player
  'media_player.nest_hub_cast': { attributes: { friendly_name: 'Nest HUB' }, area: 'wohnzimmer', platform: 'cast' },
  'media_player.tablet': { attributes: { friendly_name: 'Tablet' }, area: 'kuche', platform: 'androidtv_remote' },
  'tts.google_translate_de': {},
  'tts.openai_tts': {},
})

describe('announcements', () => {
  it('offers Music Assistant players by default, each with its room and floor', () => {
    const speakers = announceSpeakers(hass, {})
    expect(speakers.map(s => s.entity).sort()).toEqual(['media_player.bad', 'media_player.kuche', 'media_player.nest_hub'])
    expect(speakers.find(s => s.entity === 'media_player.bad')).toEqual({ entity: 'media_player.bad', name: 'Lautsprecher', area: 'Bad', floor: 'Obergeschoss', ma: true })
  })

  it('takes the speakers set, in their order, and drops unknown ones', () => {
    const speakers = announceSpeakers(hass, { speakers: ['media_player.tablet', 'media_player.gone', 'media_player.kuche'] })
    expect(speakers.map(s => [s.entity, !!s.ma])).toEqual([['media_player.tablet', false], ['media_player.kuche', true]])
  })

  it('groups by room and offers floors only when there are two', () => {
    const speakers = announceSpeakers(hass, {})
    expect(byRoom(speakers).map(([room]) => room)).toEqual(['Bad', 'Küche', 'Wohnzimmer'])
    expect(floorsOf(speakers)).toEqual(['Erdgeschoss', 'Obergeschoss'])
    expect(floorsOf(speakers.filter(s => s.floor === 'Erdgeschoss'))).toEqual([])
  })

  it('prefers a natural voice over Google Translate', () => {
    expect(defaultTts(hass)).toBe('tts.openai_tts')
  })

  it('sends MA players one announcement with the volume and others tts.speak', () => {
    const speakers = announceSpeakers(hass, { speakers: ['media_player.kuche', 'media_player.tablet', 'media_player.bad'] })
    expect(announceCalls(speakers, '  Essen ist fertig ', 'tts.openai_tts', 60)).toEqual([
      { domain: 'music_assistant', service: 'play_announcement', data: { message: 'Essen ist fertig', tts_entity_id: 'tts.openai_tts', announce_volume: 60 }, target: { entity_id: ['media_player.kuche', 'media_player.bad'] } },
      { domain: 'tts', service: 'speak', data: { message: 'Essen ist fertig', media_player_entity_id: ['media_player.tablet'], cache: true }, target: { entity_id: 'tts.openai_tts' } },
    ])
  })

  it('sends nothing without text or speakers', () => {
    const speakers = announceSpeakers(hass, {})
    expect(announceCalls(speakers, '   ', 'tts.openai_tts')).toEqual([])
    expect(announceCalls([], 'Hallo', 'tts.openai_tts')).toEqual([])
  })

  it('has no card unless asked for, or without a voice', () => {
    expect(announceSettings(hass, undefined)).toBeUndefined()
    expect(announceSettings(hass, false)).toBeUndefined()
    expect(announceSettings(hass, true)).toMatchObject({ tts: 'tts.openai_tts' })
    expect(announceSettings(hass, {})).toMatchObject({ tts: 'tts.openai_tts' })
    expect(announceSettings(hassWith({ 'media_player.kuche': { attributes: { mass_player_type: 'player' }, area: 'kuche' } }), {})).toBeUndefined()
    expect(announceSettings(hass, { tts: 'tts.missing', presets: [' ', 'Hallo'] })).toMatchObject({ tts: 'tts.openai_tts', presets: ['Hallo'] })
  })

  it('offers languages only with an AI task to translate', () => {
    expect(announceSettings(hass, true)).not.toHaveProperty('languages')
    const withAi = hassWith({
      'media_player.kuche': { attributes: { mass_player_type: 'player' }, area: 'kuche', platform: 'music_assistant' },
      'tts.openai_tts': {}, 'ai_task.openai_ai_task': {},
    })
    expect(announceSettings(withAi, true)).toMatchObject({ ai_task: 'ai_task.openai_ai_task', languages: ['en', 'es', 'it', 'fr'] })
    expect(announceSettings(withAi, { languages: ['ES', ' tr ', 'es'] })).toMatchObject({ languages: ['es', 'tr'] })
    expect(announceSettings(withAi, { languages: [] })).not.toHaveProperty('ai_task')
  })

  it('asks the AI task for the translation and reads it from the answer', () => {
    const msg = translateMessage(' Essen ist fertig ', 'es', 'ai_task.openai_ai_task')
    expect(msg).toMatchObject({ type: 'call_service', domain: 'ai_task', service: 'generate_data', return_response: true })
    expect(msg.service_data.entity_id).toBe('ai_task.openai_ai_task')
    expect(msg.service_data.instructions).toContain('Spanish')
    expect(msg.service_data.instructions.endsWith('Essen ist fertig')).toBe(true)
    expect(translationOf({ response: { data: ' "¡La comida está lista!" ' } })).toBe('¡La comida está lista!')
    expect(translationOf({ response: { data: '' } })).toBeUndefined()
    expect(translationOf(undefined)).toBeUndefined()
    expect(languageName('es', 'de')).toBe('Spanisch')
  })
})
