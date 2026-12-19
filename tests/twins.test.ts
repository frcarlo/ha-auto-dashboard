import { describe, expect, it } from 'vitest'
import { allEntities, areaEntities } from '../src/model'
import { maTwin, nativeTwin, speakerInCharge, speakerTwins, withTwin } from '../src/twins'
import type { HomeAssistant } from '../src/types'

type Spec = { state: string; attributes?: Record<string, unknown>; device: string; platform: string; labels?: string[] }

function hassWith(states: Record<string, Spec>, devices: Record<string, { identifiers?: [string, string][]; connections?: [string, string][] }>): HomeAssistant {
  return {
    states: Object.fromEntries(Object.entries(states).map(([id, s]) => [id, { entity_id: id, state: s.state, attributes: s.attributes ?? {}, last_changed: '2026-12-03T10:00:00Z' }])),
    entities: Object.fromEntries(Object.entries(states).map(([id, s]) => [id, { entity_id: id, device_id: s.device, platform: s.platform, labels: s.labels ?? [] }])),
    devices: Object.fromEntries(Object.entries(devices).map(([id, d]) => [id, { id, area_id: 'jonathan', ...d }])),
    areas: { jonathan: { area_id: 'jonathan', name: 'Zimmer Jonathan' } },
    themes: { darkMode: true }, language: 'de', callService: async () => undefined,
  } as unknown as HomeAssistant
}

const devices = {
  sonos: { identifiers: [['sonos', 'RINCON_000E5877075E01400']] as [string, string][] },
  ma_sonos: { identifiers: [['music_assistant', 'RINCON_000E5877075E01400']] as [string, string][] },
  cast: { identifiers: [['cast', '0f286f5f942bc5a377026eb89f7b1d62']] as [string, string][] },
  ma_cast: { identifiers: [['music_assistant', '0f286f5f-942b-c5a3-7702-6eb89f7b1d62']] as [string, string][] },
  // Music Assistant's dashboard display for the same Cast device is no speaker
  ma_display: { identifiers: [['music_assistant', 'dashboard:chromecast_0f286f5f-942b-c5a3-7702-6eb89f7b1d62']] as [string, string][] },
  jbl: { connections: [['mac', '88:D0:39:E6:89:65']] as [string, string][] },
  ma_jbl: { identifiers: [['music_assistant', 'up88d039e68965']] as [string, string][] },
  tv: { identifiers: [['androidtv', 'x']] as [string, string][], connections: [['mac', '68:07:0a:ff:fc:48']] as [string, string][] },
  ma_tv: { identifiers: [['music_assistant', 'up68070afffc48']] as [string, string][] },
}

const story = { media_title: 'Kapitel 07', media_artist: 'Bibi Blocksberg', entity_picture: '/cover.jpg' }

const states: Record<string, Spec> = {
  'media_player.lautsprecher': { state: 'playing', attributes: story, device: 'sonos', platform: 'sonos' },
  'media_player.zimmer_jonathan': { state: 'playing', attributes: { mass_player_type: 'player' }, device: 'ma_sonos', platform: 'music_assistant' },
  'media_player.nest': { state: 'idle', device: 'cast', platform: 'cast' },
  'media_player.nest_ma': { state: 'idle', attributes: { mass_player_type: 'player' }, device: 'ma_cast', platform: 'music_assistant' },
  'media_player.nest_display': { state: 'idle', device: 'ma_display', platform: 'music_assistant' },
  'media_player.jbl': { state: 'off', device: 'jbl', platform: 'dlna_dmr' },
  'media_player.jbl_ma': { state: 'idle', attributes: { mass_player_type: 'player' }, device: 'ma_jbl', platform: 'music_assistant' },
  'media_player.tv': { state: 'on', attributes: { device_class: 'tv' }, device: 'tv', platform: 'androidtv' },
  'media_player.tv_ma': { state: 'idle', attributes: { mass_player_type: 'player' }, device: 'ma_tv', platform: 'music_assistant' },
}

describe('speaker twins', () => {
  const hass = hassWith(states, devices)

  it('pairs a speaker with Music Assistant\'s player by Sonos id, Cast UUID or MAC, but never a TV', () => {
    expect(Object.fromEntries(speakerTwins(hass).toMa)).toEqual({
      'media_player.lautsprecher': 'media_player.zimmer_jonathan',
      'media_player.nest': 'media_player.nest_ma',
      'media_player.jbl': 'media_player.jbl_ma',
    })
    expect(nativeTwin(hass, 'media_player.zimmer_jonathan')).toBe('media_player.lautsprecher')
    expect(maTwin(hass, 'media_player.tv')).toBeUndefined()
  })

  it('shows each speaker once, as Music Assistant\'s player', () => {
    const ids = allEntities(hass).map(e => e.entity_id)
    expect(ids).not.toContain('media_player.lautsprecher')
    expect(ids).not.toContain('media_player.nest')
    expect(ids).toEqual(expect.arrayContaining(['media_player.zimmer_jonathan', 'media_player.nest_ma', 'media_player.tv', 'media_player.tv_ma']))
    expect(areaEntities(hass, 'jonathan').map(e => e.entity_id)).not.toContain('media_player.jbl')
  })

  it('keeps the speaker\'s own player when Music Assistant\'s is hidden', () => {
    const hidden = hassWith({ ...states, 'media_player.zimmer_jonathan': { ...states['media_player.zimmer_jonathan']!, labels: ['no_dboard'] } }, devices)
    const ids = allEntities(hidden, { labels: ['no_dboard'] }).map(e => e.entity_id)
    expect(ids).toContain('media_player.lautsprecher')
    expect(ids).not.toContain('media_player.zimmer_jonathan')
  })

  it('tells what the speaker plays when only its own player knows it', () => {
    const shown = allEntities(hass).find(e => e.entity_id === 'media_player.zimmer_jonathan')!
    expect(shown.state).toBe('playing')
    expect(shown.attributes).toMatchObject({ ...story, mass_player_type: 'player' })
    // The same object while nothing changes, so cards don't re-render for nothing
    expect(withTwin(hass, hass.states['media_player.zimmer_jonathan']!)).toBe(shown)
  })

  it('keeps Music Assistant\'s own title when it plays itself', () => {
    // The speaker then plays Music Assistant's stream, whatever title it reads from it
    const own = hassWith({
      ...states,
      'media_player.zimmer_jonathan': { ...states['media_player.zimmer_jonathan']!, attributes: { mass_player_type: 'player', active_queue: 'RINCON_000E5877075E01400', media_title: 'Teardrop' } },
      'media_player.lautsprecher': { ...states['media_player.lautsprecher']!, attributes: { ...story, media_content_id: 'http://ma:8097/flow/s/RINCON_000E5877075E01400/1.flac' } },
    }, devices)
    expect(withTwin(own, own.states['media_player.zimmer_jonathan']!).attributes.media_title).toBe('Teardrop')
  })

  describe('when a phone plays on the speaker', () => {
    const ma = { mass_player_type: 'player', active_queue: 'RINCON_000E5877075E01400', media_title: 'Blue Christmas', media_artist: 'Michael Bublé', app_id: 'music_assistant' }
    const phone = { media_title: 'Song vom Handy', media_artist: 'Jemand', source: 'Spotify Connect', media_content_id: 'x-sonos-vli:RINCON_000E5877075E01400:2,spotify:abc' }
    const with2 = (maSpec: Partial<Spec>, nativeSpec: Partial<Spec>) => hassWith({
      ...states,
      'media_player.zimmer_jonathan': { ...states['media_player.zimmer_jonathan']!, ...maSpec },
      'media_player.lautsprecher': { ...states['media_player.lautsprecher']!, ...nativeSpec },
    }, devices)

    it('shows what the speaker plays, not Music Assistant\'s stale last track', () => {
      const h = with2({ state: 'playing', attributes: ma }, { state: 'playing', attributes: phone })
      const shown = withTwin(h, h.states['media_player.zimmer_jonathan']!)
      expect(shown.attributes).toMatchObject({ media_title: 'Song vom Handy', media_artist: 'Jemand', mass_player_type: 'player' })
      expect(shown.attributes.app_id).toBeUndefined()
      expect(speakerInCharge(h, h.states['media_player.zimmer_jonathan']!)?.entity_id).toBe('media_player.lautsprecher')
    })

    it('shows the speaker paused when Music Assistant still says playing', () => {
      const h = with2({ state: 'playing', attributes: ma }, { state: 'paused', attributes: phone })
      expect(withTwin(h, h.states['media_player.zimmer_jonathan']!).state).toBe('paused')
    })

    it('keeps Music Assistant when the speaker plays its stream', () => {
      const stream = { media_title: 'Blue Christmas', media_content_id: 'http://192.168.1.2:8097/single/x/RINCON_000E5877075E01400/1/RINCON_000E5877075E01400.wav' }
      const h = with2({ state: 'playing', attributes: ma }, { state: 'playing', attributes: stream })
      expect(withTwin(h, h.states['media_player.zimmer_jonathan']!)).toBe(h.states['media_player.zimmer_jonathan'])
      expect(speakerInCharge(h, h.states['media_player.zimmer_jonathan']!)).toBeUndefined()
    })

    it('keeps the speaker in the list while Music Assistant\'s player is unavailable', () => {
      const h = with2({ state: 'unavailable', attributes: { mass_player_type: 'player' } }, { state: 'playing', attributes: phone })
      const shown = withTwin(h, h.states['media_player.zimmer_jonathan']!)
      expect(shown.state).toBe('playing')
      expect(shown.attributes.media_title).toBe('Song vom Handy')
    })
  })
})
