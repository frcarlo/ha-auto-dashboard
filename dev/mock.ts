// Fake Home Assistant for the dev harness: registries, states and a callService that mutates them.
import type { HassEntity, HomeAssistant } from '../src/types'
import { PS_DAYS, effectiveRuns, psDayOf, type PsBlock, type PsState, type PsZone } from '../src/preset-schedule'

/** Hue and saturation as rgb, for a light set to a color */
const hsRgb = ([h, s]: [number, number]) => {
  const f = (n: number) => { const k = (n + h / 30) % 12; const a = (s / 100) * 0.5; return Math.round(255 * (0.5 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))) }
  return [f(0), f(8), f(4)]
}

type Def = [entityId: string, state: string, attributes: Record<string, unknown>, area: string, extra?: Record<string, unknown>]

const defs: Def[] = [
  ['light.wohnzimmer_decke', 'on', { friendly_name: 'Wohnzimmer Decke', brightness: 180, supported_color_modes: ['brightness'] }, 'wohnzimmer'],
  ['light.wohnzimmer_stehlampe', 'off', { friendly_name: 'Stehlampe', supported_color_modes: ['color_temp', 'hs'], min_color_temp_kelvin: 2200, max_color_temp_kelvin: 6500, color_temp_kelvin: 2700 }, 'wohnzimmer'],
  ['climate.wohnzimmer', 'heat', { friendly_name: 'Wohnzimmer Thermostat', current_temperature: 21.4, temperature: 22, hvac_action: 'heating', target_temp_step: 0.5, hvac_modes: ['off', 'heat', 'auto'], min_temp: 7, max_temp: 30 }, 'wohnzimmer'],
  ['sensor.wohnzimmer_temperatur', '21.3', { friendly_name: 'Wohnzimmer Temperatur', device_class: 'temperature', unit_of_measurement: '°C', state_class: 'measurement' }, 'wohnzimmer'],
  ['sensor.wohnzimmer_luftfeuchte', '48', { friendly_name: 'Wohnzimmer Luftfeuchte', device_class: 'humidity', unit_of_measurement: '%' }, 'wohnzimmer'],
  ['sensor.wohnzimmer_co2', '612', { friendly_name: 'Wohnzimmer CO2', device_class: 'carbon_dioxide', unit_of_measurement: 'ppm' }, 'wohnzimmer'],
  ['binary_sensor.wohnzimmer_fenster', 'on', { friendly_name: 'Wohnzimmer Fenster', device_class: 'window' }, 'wohnzimmer'],
  ['media_player.wohnzimmer_sonos', 'playing', { friendly_name: 'Wohnzimmer Sonos', media_title: 'Teardrop', media_artist: 'Massive Attack', supported_features: 16417 }, 'wohnzimmer'],
  ['cover.wohnzimmer_dachfenster', 'closed', { friendly_name: 'Wohnzimmer Dachfenster', supported_features: 15, device_class: 'window', current_position: 0 }, 'wohnzimmer'],
  ['input_boolean.gastmodus', 'off', { friendly_name: 'Gastmodus' }, 'wohnzimmer'],
  ['fan.wohnzimmer', 'on', { friendly_name: 'Wohnzimmer Ventilator', percentage: 60, percentage_step: 10, supported_features: 63, oscillating: true, direction: 'forward', preset_modes: ['Natur', 'Nacht', 'Turbo'], preset_mode: 'Natur' }, 'wohnzimmer'],
  ['cover.wohnzimmer_rollo', 'open', { friendly_name: 'Wohnzimmer Rollo', device_class: 'shutter', supported_features: 143, current_tilt_position: 35, current_position: 70 }, 'wohnzimmer'],
  ['switch.wohnzimmer_steckdose', 'off', { friendly_name: 'Wohnzimmer Steckdose', device_class: 'outlet' }, 'wohnzimmer'],
  ['scene.wohnzimmer_kino', new Date(Date.now() - 2 * 3600_000).toISOString(), { friendly_name: 'Wohnzimmer Kino', id: 'kino' }, 'wohnzimmer'],
  // A kitchen timer that runs, and one that waits
  ['timer.nudeln', 'active', { friendly_name: 'Nudeln', duration: '0:10:00', remaining: '0:10:00', finishes_at: new Date(Date.now() + 200_000).toISOString(), editable: true }, 'kuche'],
  ['timer.timer_10_minuten', 'idle', { friendly_name: 'Timer 10 Minuten', duration: '0:10:00', editable: true }, 'kuche'],
  // No room of its own: it sets the kitchen's lights only, so it belongs to the kitchen
  ['scene.kuche_hell', new Date(Date.now() - 5 * 86400_000).toISOString(), { friendly_name: 'Küche hell', id: 'hell', entity_id: ['light.kuche', 'light.kuche_theke'] }, null as unknown as string],
  ['scene.esszimmer_abendessen', new Date(Date.now() - 26 * 3600_000).toISOString(), { friendly_name: 'Abendessen', icon: 'mdi:silverware-fork-knife', id: 'abendessen' }, 'esszimmer'],

  ['light.kuche', 'off', { friendly_name: 'Küche Licht', supported_color_modes: ['brightness'] }, 'kuche'],
  ['light.kuche_theke', 'off', { friendly_name: 'Küche Theke', supported_color_modes: ['onoff'] }, 'kuche'],
  ['sensor.kuche_temperatur', '20.1', { friendly_name: 'Küche Temperatur', device_class: 'temperature', unit_of_measurement: '°C', state_class: 'measurement' }, 'kuche'],
  ['binary_sensor.kuche_fenster', 'off', { friendly_name: 'Küche Fenster', device_class: 'window' }, 'kuche'],
  ['media_player.kuche_radio', 'paused', { friendly_name: 'Küche Radio', app_name: 'Radio Bremen', supported_features: 16417 }, 'kuche'],
  ['switch.kuche_kaffee', 'on', { friendly_name: 'Kaffeemaschine', device_class: 'outlet' }, 'kuche'],
  // Buttons: one that does something in the room, and an identify button that stays out
  ['button.kuche_dunstabzug_nachlauf', '2026-11-08T18:00:00+00:00', { friendly_name: 'Dunstabzug Nachlauf' }, 'kuche'],
  ['button.kuche_dunstabzug_identifizieren', 'unknown', { friendly_name: 'Dunstabzug Identifizieren' }, 'kuche'],

  ['light.esszimmer', 'on', { friendly_name: 'Esszimmer', brightness: 90, supported_color_modes: ['brightness'] }, 'esszimmer'],
  ['cover.esszimmer', 'closed', { friendly_name: 'Esszimmer Rollo', supported_features: 15, current_position: 0 }, 'esszimmer'],
  ['cover.esszimmer_markise', 'open', { friendly_name: 'Esszimmer Markise', supported_features: 15, device_class: 'awning', current_position: 60 }, 'esszimmer'],

  // Supports lock.open (feature 1), like the Nuki: the doorbell popup offers "Open door"
  ['lock.eingangstur', 'locked', { friendly_name: 'Haustür', supported_features: 1 }, 'eingangstur'],
  ['binary_sensor.eingangstur_kontakt', 'off', { friendly_name: 'Haustür Kontakt', device_class: 'door' }, 'eingangstur'],
  ['binary_sensor.flur_bewegung', 'on', { friendly_name: 'Flur Bewegung', device_class: 'motion' }, 'flur'],
  // Presence and motion in a few rooms, for who was where on the security page
  ['binary_sensor.wohnzimmer_praesenz', 'on', { friendly_name: 'Wohnzimmer Präsenz', device_class: 'occupancy' }, 'wohnzimmer'],
  ['binary_sensor.kuche_bewegung', 'off', { friendly_name: 'Küche Bewegung', device_class: 'motion' }, 'kuche'],
  ['binary_sensor.bad_bewegung', 'off', { friendly_name: 'Bad Bewegung', device_class: 'motion' }, 'bad'],
  ['binary_sensor.schlafzimmer_praesenz', 'off', { friendly_name: 'Schlafzimmer Präsenz', device_class: 'presence' }, 'schlafzimmer'],
  ['light.flur', 'off', { friendly_name: 'Flur', supported_color_modes: ['onoff'] }, 'flur'],

  ['light.schlafzimmer', 'off', { friendly_name: 'Schlafzimmer Licht', supported_color_modes: ['brightness'] }, 'schlafzimmer'],
  ['binary_sensor.schlafzimmer_fenster', 'off', { friendly_name: 'Schlafzimmer Fenster', device_class: 'window' }, 'schlafzimmer'],
  ['sensor.schlafzimmer_luftfeuchte', '55', { friendly_name: 'Schlafzimmer Luftfeuchte', device_class: 'humidity', unit_of_measurement: '%' }, 'schlafzimmer'],
  ['cover.schlafzimmer', 'closed', { friendly_name: 'Schlafzimmer Rollo', supported_features: 15, current_position: 0 }, 'schlafzimmer'],

  ['light.bad', 'off', { friendly_name: 'Bad Spiegel', supported_color_modes: ['onoff'] }, 'bad'],
  ['climate.bad', 'off', { friendly_name: 'Bad Heizung', current_temperature: 19.8, temperature: 21 }, 'bad'],
  ['sensor.bad_temperatur', '19.8', { friendly_name: 'Bad Temperatur', device_class: 'temperature', unit_of_measurement: '°C', state_class: 'measurement' }, 'bad'],
  ['sensor.bad_schalter_device_temperature', '31.5', { friendly_name: 'Bad Schalter Gerätetemperatur', device_class: 'temperature', unit_of_measurement: '°C', state_class: 'measurement' }, 'bad'],
  ['sensor.bad_luftfeuchte', '71', { friendly_name: 'Bad Luftfeuchte', device_class: 'humidity', unit_of_measurement: '%' }, 'bad'],

  ['light.buro_keller', 'on', { friendly_name: 'Büro Keller Schreibtisch', brightness: 255, supported_color_modes: ['brightness'] }, 'buro_keller'],
  ['sensor.buro_keller_leistung', '142.6', { friendly_name: 'Büro Keller Leistung', device_class: 'power', unit_of_measurement: 'W', state_class: 'measurement' }, 'buro_keller'],
  ['sensor.buro_keller_pc', '86', { friendly_name: 'Büro Keller PC', device_class: 'power', unit_of_measurement: 'W', state_class: 'measurement' }, 'buro_keller'],
  ['sensor.kuche_backofen', '1.85', { friendly_name: 'Küche Backofen', device_class: 'power', unit_of_measurement: 'kW', state_class: 'measurement' }, 'kuche'],
  ['sensor.wohnzimmer_tv_leistung', '96', { friendly_name: 'Wohnzimmer TV Leistung', device_class: 'power', unit_of_measurement: 'W' }, 'wohnzimmer'],
  ['todo.einkauf', '3', { friendly_name: 'Einkaufsliste' }, 'kuche'],
  ['todo.werkstatt', '0', { friendly_name: 'Werkstatt' }, 'garage'],
  ['sensor.garten_temperatur', '9.4', { friendly_name: 'Garten Temperatur', device_class: 'temperature', unit_of_measurement: '°C' }, 'garten'],
  ['sensor.garten_luftfeuchte', '82', { friendly_name: 'Garten Luftfeuchte', device_class: 'humidity', unit_of_measurement: '%' }, 'garten'],
  ['switch.buro_keller_drucker', 'unavailable', { friendly_name: 'Drucker' }, 'buro_keller'],

  ['light.garage', 'off', { friendly_name: 'Garage', supported_color_modes: ['onoff'] }, 'garage'],
  ['light.haustur', 'off', { friendly_name: 'Haustürlicht', supported_color_modes: ['onoff'] }, 'eingangstur'],
  // Double Take writes who it recognized at the door into this helper, through an automation
  ['input_text.gesicht_haustur', 'Leni', { friendly_name: 'Gesicht Haustür', icon: 'mdi:face-recognition' }, 'eingangstur'],
  ['binary_sensor.garage_tor', 'on', { friendly_name: 'Garagentor', device_class: 'garage_door' }, 'garage'],
  ['cover.garage_tor', 'open', { friendly_name: 'Garagentorantrieb', supported_features: 11, device_class: 'garage' }, 'garage'],
  ['binary_sensor.garage_rauch', 'off', { friendly_name: 'Garage Rauchmelder', device_class: 'smoke' }, 'garage'],
]

type DeviceDef = { id: string; name: string; model?: string; area: string; platform?: string; entities: [entityId: string, state: string, attributes: Record<string, unknown>, platform?: string, translationKey?: string][] }

// WebUntis: a pupil's timetable today and tomorrow, as lessons relative to the real clock
interface MockLesson { start: Date; minutes: number; subject: string; short: string; room: string; teacher: string; cancelled?: boolean; roomChanged?: boolean; text?: string }
const at = (offset: number, h: number, m: number) => { const d = new Date(); d.setDate(d.getDate() + offset); d.setHours(h, m, 0, 0); return d }
const SLOTS: Array<[number, number]> = [[8, 0], [8, 45], [9, 55], [10, 40], [11, 45], [12, 30], [13, 35], [14, 20]]
const day = (offset: number, plan: Array<[string, string, string, string, Partial<MockLesson>?]>, slots = SLOTS.map(([h, m]) => at(offset, h, m))): MockLesson[] =>
  plan.map(([subject, short, room, teacher, extra], i) => ({ start: slots[i]!, minutes: 45, subject, short, room, teacher, ...extra }))
const untisLessons: Record<string, MockLesson[]> = {
  // School's out for today; tomorrow the last three lessons are cancelled, like the real Untis shows it
  leni: [
    ...day(0, [['Mathematik', 'M', 'K204', 'BER'], ['Mathematik', 'M', 'K204', 'BER'], ['Englisch', 'E', 'K108', 'SMI'], ['Biologie', 'BI', 'BI1', 'KRA'], ['Sport', 'SP', 'TH1', 'WEB'], ['Sport', 'SP', 'TH1', 'WEB']]),
    ...day(1, [['Psychologie', 'PS', 'K206', 'KOS'], ['Musik', 'MU', 'MU2', 'HAR'], ['Physik', 'PH', 'PH4', 'DRE'], ['Physik', 'PH', 'PH4', 'DRE'], ['Deutsch', 'D', 'K310', 'MÖS'],
      ['Deutsch', 'D', 'K310', 'MÖS', { cancelled: true }], ['Sozialwissenschaften', 'SW', 'K306', 'AKC', { cancelled: true }], ['Sozialwissenschaften', 'SW', 'K306', 'AKC', { cancelled: true }]]),
  ],
  // In the middle of the day: lessons around now, one in another room
  tom: [
    ...day(0, [['Deutsch', 'D', 'R12', 'LAN'], ['Kunst', 'KU', 'KU1', 'FEL'], ['Mathematik', 'M', 'R12', 'OTT', { roomChanged: true, text: 'Raumtausch' }], ['Erdkunde', 'EK', 'R14', 'HAH'], ['Englisch', 'E', 'R12', 'SMI']],
      [-100, -55, -10, 35, 80].map(min => { const d = new Date(Date.now() + min * 60_000); d.setMinutes(Math.floor(d.getMinutes() / 5) * 5, 0, 0); return d })),
    ...day(1, [['Englisch', 'E', 'R12', 'SMI'], ['Sachunterricht', 'SU', 'R12', 'LAN'], ['Musik', 'MU', 'MU1', 'HAR'], ['Religion', 'RE', 'R03', 'PAU'], ['Sport', 'SP', 'TH2', 'WEB']]),
  ],
}
const end = (l: MockLesson) => new Date(l.start.getTime() + l.minutes * 60_000)
const sameDate = (a: Date, offset: number) => a.toDateString() === at(offset, 12, 0).toDateString()
const lessonAttrs = (l: MockLesson, code?: string) => ({
  subject: l.short, subject_long: l.subject, start: l.start.toISOString(), end: end(l).toISOString(), room: l.room, room_changed: !!l.roomChanged,
  teacher: l.teacher, teacher_changed: false, ...(code !== undefined ? { code } : { status: null }), text: l.text ?? null,
})
function untisDevice(key: string, name: string): DeviceDef {
  const all = untisLessons[key]!
  const held = (offset: number) => all.filter(l => sameDate(l.start, offset) && !l.cancelled)
  const now = Date.now()
  const current = all.find(l => !l.cancelled && l.start.getTime() <= now && end(l).getTime() > now)
  const next = all.find(l => !l.cancelled && l.start.getTime() > now)
  const iso = (d?: Date) => d?.toISOString() ?? 'unknown'
  const list = (offset: number, pick: (l: MockLesson) => boolean, code: string) => {
    const lessons = all.filter(l => sameDate(l.start, offset) && pick(l)).map(l => lessonAttrs(l, code))
    return [String(lessons.length), { lessons, unit_of_measurement: 'lessons', state_class: 'measurement' }] as const
  }
  const id = (suffix: string) => `${suffix.split('.')[0]}.${key}_${suffix.split('.')[1]}`
  return {
    id: `dev-untis-${key}`, name, model: 'WebUntis', area: 'kinderzimmer', platform: 'untis', entities: [
      [id('calendar.stundenplan'), 'off', { friendly_name: `${name} Stundenplan`, message: next?.subject }, 'untis', 'timetable'],
      [id('sensor.aktuelle_stunde'), current?.subject ?? 'unknown', current ? lessonAttrs(current) : {}, 'untis', 'current_lesson'],
      [id('sensor.nachste_stunde'), next?.subject ?? 'unknown', next ? lessonAttrs(next) : {}, 'untis', 'next_lesson'],
      [id('sensor.schulbeginn_heute'), iso(held(0)[0]?.start), { device_class: 'timestamp' }, 'untis', 'today_start'],
      [id('sensor.schulende_heute'), iso(held(0).length ? end(held(0).at(-1)!) : undefined), { device_class: 'timestamp' }, 'untis', 'today_end'],
      [id('sensor.schulbeginn_morgen'), iso(held(1)[0]?.start), { device_class: 'timestamp' }, 'untis', 'tomorrow_start'],
      [id('sensor.schulende_morgen'), iso(held(1).length ? end(held(1).at(-1)!) : undefined), { device_class: 'timestamp' }, 'untis', 'tomorrow_end'],
      [id('sensor.ausfalle_heute'), ...list(0, l => !!l.cancelled, 'cancelled'), 'untis', 'cancelled_today'],
      [id('sensor.ausfalle_morgen'), ...list(1, l => !!l.cancelled, 'cancelled'), 'untis', 'cancelled_tomorrow'],
      [id('sensor.anderungen_heute'), ...list(0, l => !l.cancelled && (!!l.roomChanged || !!l.text), 'irregular'), 'untis', 'changed_today'],
      [id('sensor.anderungen_morgen'), ...list(1, l => !l.cancelled && (!!l.roomChanged || !!l.text), 'irregular'), 'untis', 'changed_tomorrow'],
    ],
  }
}
/** The pupils' timetables as HA's calendar API returns them, cancelled lessons marked like the integration does */
const untisEvents = (key: string) => (untisLessons[key] ?? []).map((l, i) => ({
  uid: `untis-${key}-${i}`, summary: l.cancelled ? `❌ ${l.subject} (entfällt)` : l.subject, location: l.room, description: `Lehrer: ${l.teacher}`,
  start: { dateTime: l.start.toISOString() }, end: { dateTime: end(l).toISOString() },
}))

const PROGRAMS = ['dishcare_dishwasher_program_eco_50', 'dishcare_dishwasher_program_auto_2', 'dishcare_dishwasher_program_quick_45']
const ENUM = (options: string[]) => ({ device_class: 'enum', options })

// A still for each camera, drawn: sky or wall, ground, and a shape for what stands there
const still = (top: string, bottom: string, shape: string) => `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><defs><linearGradient id="g" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs><rect width="640" height="400" fill="url(#g)"/>${shape}</svg>`)}`
const MOTION = { device_class: 'motion' }

// Appliances and a TV as their integrations bring them: one device with many entities each

// Music Assistant: a few speakers, one Spotify account, a small library. Covers are drawn, so the harness needs no network.
const cover = (hue: number, text = '') => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue} 70% 55%)"/><stop offset="1" stop-color="hsl(${(hue + 60) % 360} 60% 25%)"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/><circle cx="220" cy="80" r="70" fill="#fff" opacity=".12"/><text x="24" y="270" font-family="sans-serif" font-size="34" font-weight="700" fill="#fff" opacity=".85">${text}</text></svg>`)}`
type Mi = { uri: string; name: string; media_type: string; image?: string; artists?: { name: string }[]; album?: { name: string }; favorite?: boolean }
const mi = (media_type: string, id: number, name: string, hue: number, artist?: string): Mi => ({
  uri: `library://${media_type}/${id}`, name, media_type, image: cover(hue, name.split(' ')[0]!.slice(0, 10)),
  ...(artist ? { artists: [{ name: artist }] } : {}),
})
const library: Record<string, Mi[]> = {
  playlist: [
    mi('playlist', 1, 'Sonntagmorgen', 30), mi('playlist', 2, 'Kochen mit Musik', 340), mi('playlist', 3, 'Italo Classics', 200),
    mi('playlist', 4, 'Fokus', 260), mi('playlist', 5, 'Party im Garten', 120), mi('playlist', 6, 'Einschlafen', 230), mi('playlist', 7, 'Roadtrip 2026', 10),
  ],
  album: [
    mi('album', 11, 'Mezzanine', 280, 'Massive Attack'), mi('album', 12, 'Che Fantastica Storia', 40, 'Antonello Venditti'), mi('album', 13, 'Random Access Memories', 50, 'Daft Punk'),
    mi('album', 14, 'Blue', 210, 'Joni Mitchell'), mi('album', 15, 'In Rainbows', 15, 'Radiohead'),
  ],
  artist: [mi('artist', 21, 'Massive Attack', 280), mi('artist', 22, 'Lucio Dalla', 30), mi('artist', 23, 'Daft Punk', 50), mi('artist', 24, 'Radiohead', 15), mi('artist', 25, 'Nina Simone', 320)],
  track: [
    mi('track', 31, 'Teardrop', 280, 'Massive Attack'), mi('track', 32, 'Caruso', 30, 'Lucio Dalla'), mi('track', 33, 'Get Lucky', 50, 'Daft Punk'),
    mi('track', 34, 'Feeling Good', 320, 'Nina Simone'), mi('track', 35, 'Nude', 15, 'Radiohead'),
  ],
  radio: [mi('radio', 41, 'Radio Bremen Eins', 190), mi('radio', 42, 'Deutschlandfunk', 0), mi('radio', 43, 'FluxFM', 300), mi('radio', 44, 'LolliRadio Italia', 100), mi('radio', 45, 'WDR 2', 220)],
}
const tracksOf = (item: Mi) => library.track.concat(library.track.map((t, i) => ({ ...t, uri: `${t.uri}-${item.uri}-${i}`, name: `${t.name} (Live)` })))

/** The queue as the Music Assistant add-on holds it, which the dashboard reads straight from the add-on */
export interface FakeQueueItem {
  queue_item_id: string
  name: string
  duration: number
  image: { type: 'thumb'; path: string; provider: string; remotely_accessible: true } | null
  media_item: Mi & { album?: { name: string } }
}
export const fakeQueue = { id: 'ma_kuche', items: [] as FakeQueueItem[], current: 0 }
let queueSeq = 0
function queueItem(t: Mi): FakeQueueItem {
  const n = ++queueSeq
  return {
    queue_item_id: `qi${n}`, name: `${t.artists?.[0]?.name ?? ''} - ${t.name}`, duration: 170 + (n * 37) % 130,
    image: t.image ? { type: 'thumb', path: t.image, provider: 'builtin', remotely_accessible: true } : null,
    media_item: { ...t, album: { name: library.album.find(a => a.artists?.[0]?.name === t.artists?.[0]?.name)?.name ?? 'Singles' } },
  }
}
export function setQueue(tracks: Mi[], current = 0) {
  fakeQueue.items = tracks.map(queueItem)
  fakeQueue.current = current
}
/** A radio from a track: the track, then songs like it */
function radioFrom(track: Mi) {
  const like = [...library.track, ...tracksOf(library.playlist[0]!)].filter(t => t.uri !== track.uri)
  setQueue([track, ...like.slice(3), ...like.slice(0, 3)])
}
// Three played, Teardrop now, the rest of a playlist to come
{
  const list = tracksOf(library.playlist[0]!)
  setQueue([...list.slice(7), ...list.slice(0, 7)], 3)
}
/** What a player shows for a queue item */
export function queueAttributes(item: FakeQueueItem) {
  const m = item.media_item
  return {
    media_title: m.name, media_artist: m.artists?.[0]?.name, media_album_name: m.album?.name, media_content_id: m.uri, entity_picture_local: m.image,
    media_position: 0, media_position_updated_at: new Date().toISOString(), media_duration: item.duration,
  }
}

// Two Spotify accounts, as a Sonos speaker's media browser lists them; the first belongs to spotify_frank
/** HA's media as the browser shows it: the sources, an Immich account with albums, and local media */
const IMMICH = 'media-source://immich/u1'
const MOCK_ALBUMS: Record<string, { title: string; count: number }> = {
  italien: { title: 'Italien', count: 12 },
  garten: { title: 'Garten', count: 5 },
  leer: { title: '', count: 0 },
}
function mediaBrowse(id?: string) {
  const dir = (title: string, media_content_id: string, thumbnail?: string) => ({ title, media_content_id, media_class: 'directory', media_content_type: 'image', can_expand: true, can_play: false, thumbnail })
  if (!id) return { ...dir('Medien', 'media-source://'), children: [dir('Immich', 'media-source://immich'), dir('Lokale Medien', 'media-source://media_source')] }
  if (id === 'media-source://immich') return { ...dir('Immich', id), children: [dir('Frank Carlo', IMMICH)] }
  if (id === 'media-source://media_source') return { ...dir('Lokale Medien', id), children: [] }
  if (id === IMMICH) return { ...dir('Frank Carlo', id), children: [dir('albums', `${IMMICH}|albums`), dir('favorites', `${IMMICH}|favorites|favorites`)] }
  if (id === `${IMMICH}|albums`) return { ...dir('albums', id), children: Object.entries(MOCK_ALBUMS).map(([key, a]) => dir(a.title, `${IMMICH}|albums|${key}`, `/immich/u1/${key}-0/thumbnail/image/jpeg`)) }
  const key = id.split('|')[2] ?? ''
  const album = MOCK_ALBUMS[key]
  if (!album) return undefined
  const children = Array.from({ length: album.count }, (_, i) => ({
    title: `IMG_${key}_${i}.jpg`, media_class: 'image', media_content_type: 'image/jpeg', media_content_id: `${id}|${key}-${i}|IMG_${key}_${i}.jpg|image/jpeg`, can_expand: false, can_play: false,
  }))
  // A video in between, and one photo twice as RAW + JPEG, like Immich lists them
  return { ...dir(album.title, id), children: album.count ? [...children.slice(0, 2), { ...children[1]!, media_content_id: `${children[1]!.media_content_id}-raw` },
    { title: 'clip.mp4', media_class: 'video', media_content_type: 'video/mp4', media_content_id: `${id}|v|clip.mp4|video/mp4`, can_expand: false, can_play: true }, ...children.slice(2)] : [] }
}
/** A picture for a media id: a gradient with its number, portrait for every third one */
function mediaPicture(id: string) {
  const n = Number(/-(\d+)/.exec(id)?.[1] ?? 0)
  const hue = (n * 47) % 360
  const [w, h] = n % 3 === 2 ? [900, 1400] : [1600, 1000]
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},70%,55%)"/><stop offset="1" stop-color="hsl(${(hue + 80) % 360},60%,25%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><text x="50%" y="50%" font-size="${h / 4}" text-anchor="middle" dominant-baseline="middle" fill="rgba(255,255,255,.5)" font-family="sans-serif">${n + 1}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

const SPOTIFY_ACCOUNTS = [{ id: 'spotify://entry-media_player.spotify_frank', title: 'frank.c' }, { id: 'spotify://01LENI', title: 'lenimusik' }]
function spotifyBrowse(id: string) {
  const sp = (account: string, kind: string, n: number, name: string, hue: number, cls: string) => ({
    title: name, media_class: cls, media_content_type: `spotify://${cls}`, media_content_id: `${account.toLowerCase()}/spotify:${kind}:${n}`,
    thumbnail: cover(hue, name.split(' ')[0]!.slice(0, 10)), can_play: true, can_expand: cls !== 'track',
  })
  const account = SPOTIFY_ACCOUNTS.find(a => id.toLowerCase().startsWith(a.id.toLowerCase()))
  if (!account) return undefined
  const leni = account.title === 'lenimusik'
  const names = leni ? ['Pferde-Hörspiele', 'Tanzen!', 'Hausaufgaben', 'Lieblingslieder'] : ['Discover Weekly', 'Italo Disco', 'Jazz am Abend', 'Workout', 'Daniel Caesar Mix', 'Release Radar', 'Kochen', 'Sommer 2026']
  const tracks = (k: string) => ['Little Rowboat', 'Get You', 'Best Part', 'Vasco', 'Sere nere', 'Azzurro', 'Volare', 'Caruso', 'Ciao'].map((t, i) => sp(account.id, 'track', i + (k.length * 10), t, (i * 40 + k.length * 7) % 360, 'track'))
  const lists: Record<string, ReturnType<typeof sp>[]> = {
    current_user_playlists: names.map((n, i) => sp(account.id, 'playlist', i, n, (i * 47 + (leni ? 90 : 0)) % 360, 'playlist')),
    current_user_recently_played: tracks('recent'),
    current_user_followed_artists: ['Daniel Caesar', 'Vasco Rossi', 'Mina', 'Frank Ocean', 'Coez'].map((n, i) => sp(account.id, 'artist', i, n, i * 70, 'artist')),
    current_user_saved_albums: ['Never Enough', 'Blonde', 'Freudian'].map((n, i) => sp(account.id, 'album', i, n, i * 90 + 20, 'album')),
    current_user_saved_tracks: tracks('saved_tracks'),
    current_user_top_artists: leni ? [] : ['Daniel Caesar', 'A$AP Rocky'].map((n, i) => sp(account.id, 'artist', 10 + i, n, i * 120, 'artist')),
    current_user_top_tracks: [],
  }
  const key = id.split('/').pop()!
  if (id.toLowerCase() === account.id.toLowerCase()) return { title: account.title, children: Object.keys(lists).map(k => ({ title: k, media_class: 'directory', media_content_type: `spotify://${k}`, media_content_id: `${account.id}/${k}`, can_expand: true, can_play: false })) }
  if (lists[key]) return { title: key, children: lists[key] }
  return { title: 'Playlist', thumbnail: null, children: tracks(key) }
}

export const musicDefs: Def[] = [
  ['media_player.ma_kuche', 'playing', {
    friendly_name: 'Lautsprecher', mass_player_type: 'player', device_class: 'speaker', volume_level: 0.42, shuffle: false, repeat: 'off',
    media_title: 'Teardrop', media_artist: 'Massive Attack', media_album_name: 'Mezzanine', media_content_id: 'library://track/31', media_duration: 331, media_position: 74,
    media_position_updated_at: new Date().toISOString(), entity_picture_local: cover(280, 'Mezzanine'), group_members: ['media_player.ma_kuche'], supported_features: 8320575, active_queue: 'ma_kuche',
  }, 'kuche'],
  ['media_player.ma_wohnzimmer', 'idle', { friendly_name: 'Lautsprecher', mass_player_type: 'player', device_class: 'speaker', volume_level: 0.3, group_members: [], supported_features: 8320575, active_queue: 'ma_wohnzimmer' }, 'wohnzimmer'],
  ['media_player.ma_schlafzimmer', 'paused', {
    friendly_name: 'Nest Mini', mass_player_type: 'player', device_class: 'speaker', volume_level: 0.18, group_members: [], supported_features: 8320575, active_queue: 'ma_schlafzimmer',
    media_title: 'Deutschlandfunk', media_content_id: 'library://radio/42', entity_picture_local: cover(0, 'DLF'),
  }, 'schlafzimmer'],
  ['media_player.ma_buro', 'unavailable', { friendly_name: 'Büro Sonos', mass_player_type: 'player', supported_features: 8320575 }, 'buro_keller'],
  // Music Assistant's dashboard entity for a Cast display: same platform, but no player
  ['media_player.ma_nest_hub_dashboard', 'idle', { friendly_name: 'Nest Hub', device_class: 'tv', supported_features: 131840 }, 'kuche'],
  ['media_player.spotify_frank', 'idle', { friendly_name: 'Spotify Frank', supported_features: 2048 }, ''],
  // Sonos lists every Spotify account in its media browser
  ['media_player.wohnzimmer_sonos_raw', 'idle', { friendly_name: 'Wohnzimmer Sonos (direkt)', supported_features: 8321599 }, 'wohnzimmer'],
]

/** Local yyyy-mm-dd, days from today */
const dateKey = (offset: number) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const deviceDefs: DeviceDef[] = [
  // Waste Collection Schedule: one sensor per bin, the dates as attributes
  {
    id: 'dev-waste', name: 'Waste Collection Schedule', area: '', platform: 'waste_collection_schedule', entities: [
      ['sensor.waste_collection_schedule_gelbe_tonne', 'heute', { friendly_name: 'Waste Collection Schedule Gelbe Tonne', [dateKey(0)]: 'Gelbe Tonne', [dateKey(14)]: 'Gelbe Tonne', icon: 'mdi:trash-can' }],
      ['sensor.waste_collection_schedule_restmull', 'morgen', { friendly_name: 'Waste Collection Schedule Restmüll', [dateKey(1)]: 'Restmüll', [dateKey(8)]: 'Restmüll', icon: 'mdi:trash-can' }],
      ['sensor.waste_collection_schedule_biotonne', 'morgen', { friendly_name: 'Waste Collection Schedule Biotonne', [dateKey(1)]: 'Biotonne', [dateKey(8)]: 'Biotonne', icon: 'mdi:trash-can' }],
    ],
  },
  // Companion app: Frank's phone, his iPhone and watch, Leni's phone; the persons list their trackers
  {
    id: 'dev-pixel', name: 'Pixel 8', model: 'Pixel 8', area: '', platform: 'mobile_app', entities: [
      ['device_tracker.pixel_8', 'home', { friendly_name: 'Pixel 8', source_type: 'gps', gps_accuracy: 12 }],
      ['sensor.pixel_8_battery_level', '64', { friendly_name: 'Pixel 8 Battery level', device_class: 'battery', unit_of_measurement: '%' }],
      ['sensor.pixel_8_battery_state', 'charging', { friendly_name: 'Pixel 8 Battery state' }],
      ['binary_sensor.pixel_8_is_charging', 'on', { friendly_name: 'Pixel 8 Is charging', device_class: 'battery_charging' }],
      ['sensor.pixel_8_charger_type', 'wireless', { friendly_name: 'Pixel 8 Charger type' }],
      ['sensor.pixel_8_battery_health', 'good', { friendly_name: 'Pixel 8 Battery health' }],
      ['sensor.pixel_8_battery_cycle_count', '707', { friendly_name: 'Pixel 8 Battery cycle count' }],
      ['sensor.pixel_8_geocoded_location', 'Klosterstraße 52, 45481 Mülheim an der Ruhr', { friendly_name: 'Pixel 8 Geocoded location' }],
      ['sensor.pixel_8_next_alarm', at(1, 6, 0).toISOString(), { friendly_name: 'Pixel 8 Next alarm', device_class: 'timestamp' }],
      ['sensor.pixel_8_daily_steps', '2217', { friendly_name: 'Pixel 8 Daily steps', unit_of_measurement: 'steps' }],
      ['sensor.pixel_8_wifi_connection', 'Carlo-WLAN', { friendly_name: 'Pixel 8 Wifi connection' }],
      ['sensor.pixel_8_network_type', 'wifi', { friendly_name: 'Pixel 8 Network type' }],
      ['sensor.pixel_8_os_version', '17', { friendly_name: 'Pixel 8 OS version' }],
    ],
  },
  {
    id: 'dev-iphone', name: 'iPhone 15', model: 'iPhone15,4', area: '', platform: 'mobile_app', entities: [
      ['device_tracker.iphone_15', 'not_home', { friendly_name: 'iPhone 15', source_type: 'gps' }],
      ['sensor.iphone_15_battery_level_2', '41', { friendly_name: 'iPhone 15 Battery level', device_class: 'battery', unit_of_measurement: '%' }],
      ['sensor.iphone_15_battery_state', 'Not Charging', { friendly_name: 'iPhone 15 Battery state' }],
      ['sensor.iphone_15_geocoded_location', 'Schloßstraße 1, Mülheim an der Ruhr', { friendly_name: 'iPhone 15 Geocoded location' }],
      ['sensor.iphone_15_steps', '0', { friendly_name: 'iPhone 15 Steps', unit_of_measurement: 'steps' }],
      ['sensor.iphone_15_health_steps', '451', { friendly_name: 'iPhone 15 Health steps', unit_of_measurement: 'steps' }],
      ['sensor.iphone_15_ssid', 'Not Connected', { friendly_name: 'iPhone 15 SSID' }],
      ['sensor.iphone_15_bssid', 'Not Connected', { friendly_name: 'iPhone 15 BSSID' }],
      ['sensor.iphone_15_connection_type', 'Cellular', { friendly_name: 'iPhone 15 Connection type' }],
      ['sensor.iphone_15_app_version', '2026.10.3', { friendly_name: 'iPhone 15 App version' }],
    ],
  },
  {
    id: 'dev-watch', name: 'Pixel Watch 4', model: 'Pixel Watch 4', area: '', platform: 'mobile_app', entities: [
      ['device_tracker.pixel_watch_4', 'unknown', { friendly_name: 'Pixel Watch 4' }],
      ['sensor.pixel_watch_4_battery_level', '87', { friendly_name: 'Pixel Watch 4 Battery level', device_class: 'battery', unit_of_measurement: '%' }],
      ['sensor.pixel_watch_4_battery_state', 'discharging', { friendly_name: 'Pixel Watch 4 Battery state' }],
      // Battery Notes adds its own sensors to the device
      ['sensor.pixel_watch_4_battery_plus', '87.0', { friendly_name: 'Pixel Watch 4 Battery+', device_class: 'battery' }, 'battery_notes'],
    ],
  },
  {
    id: 'dev-leni-phone', name: 'Galaxy A35', model: 'SM-A356B', area: '', platform: 'mobile_app', entities: [
      ['device_tracker.galaxy_a35', 'not_home', { friendly_name: 'Galaxy A35' }],
      ['sensor.galaxy_a35_battery_level', '12', { friendly_name: 'Galaxy A35 Battery level', device_class: 'battery', unit_of_measurement: '%' }],
    ],
  },
  // Gas and water meters read by an optical sensor, with their flow
  {
    id: 'dev-meters', name: 'Zähler', area: 'waschkeller', platform: 'esphome', entities: [
      ['sensor.gaszahler_verbrauch', '5359.96', { friendly_name: 'Gaszähler Verbrauch', device_class: 'gas', state_class: 'total_increasing', unit_of_measurement: 'm³' }],
      ['sensor.gaszahler_durchfluss', '0.42', { friendly_name: 'Gaszähler Durchfluss', device_class: 'volume_flow_rate', state_class: 'measurement', unit_of_measurement: 'm³/h' }],
      ['sensor.wasserzahler_verbrauch', '714.357', { friendly_name: 'Wasserzähler Verbrauch', device_class: 'water', state_class: 'total_increasing', unit_of_measurement: 'm³' }],
      ['sensor.wasserzahler_durchfluss', '0', { friendly_name: 'Wasserzähler Durchfluss', device_class: 'volume_flow_rate', state_class: 'measurement', unit_of_measurement: 'L/min' }],
    ],
  },
  // Parcel Aggregator: one list per kind, the parcels in an attribute; the UPS integration lists its own parcel again
  {
    id: 'dev-parcels', name: 'Parcel Aggregator', area: '', platform: 'parcel_aggregator', entities: [
      ['sensor.parcel_aggregator_incoming_parcels', '2', { friendly_name: 'Parcel Aggregator Incoming parcels', unit_of_measurement: 'parcels', parcels: [
        { carrier: 'DHL', barcode: '00340434', sender: 'Thalia', status: 'out_for_delivery', delivered: false, planned_from: at(0, 10, 0).toISOString(), planned_to: at(0, 13, 0).toISOString() },
        { carrier: 'UPS', barcode: '1Z999', sender: null, status: 'in_transit', delivered: false, planned_from: null, planned_to: null },
      ] }],
      ['sensor.parcel_aggregator_awaiting_pickup', '1', { friendly_name: 'Parcel Aggregator Awaiting pickup', unit_of_measurement: 'parcels', parcels: [
        { carrier: 'Hermes', barcode: 'H123', sender: 'Zalando', status: 'awaiting_pickup', delivered: false },
      ] }],
      ['sensor.parcel_aggregator_delivered_parcels', '1', { friendly_name: 'Parcel Aggregator Delivered parcels', unit_of_measurement: 'parcels', parcels: [
        { carrier: 'DHL', barcode: '155', sender: 'BESTSECRET', status: 'delivered', delivered: true },
      ] }],
      ['sensor.parcel_aggregator_outgoing_parcels', '1', { friendly_name: 'Parcel Aggregator Outgoing parcels', unit_of_measurement: 'parcels', parcels: [
        { carrier: 'DHL', barcode: 'R1', status: 'in_transit', delivered: false },
      ] }],
      ['calendar.parcel_aggregator_deliveries', 'off', { friendly_name: 'Parcel Aggregator Deliveries' }],
    ],
  },
  {
    id: 'dev-ups', name: 'UPS', area: '', platform: 'ups', entities: [
      ['sensor.ups_incoming_parcels', '1', { friendly_name: 'UPS Incoming parcels', unit_of_measurement: 'parcels', parcels: [
        { carrier: 'UPS', barcode: '1Z999', sender: null, status: 'in_transit', delivered: false },
      ] }],
    ],
  },
  // DWD: the current warnings of the region, ?warn=on adds frost
  {
    id: 'dev-dwd', name: 'DWD Mülheim', area: '', platform: 'dwd_weather_warnings', entities: [
      ['sensor.dwd_aktuelle_warnstufe', '0', { friendly_name: 'Aktuelle Warnstufe', region_name: 'Stadt Mülheim an der Ruhr', warning_count: 0 }, undefined, 'current_warning_level'],
      ['sensor.dwd_vorwarnstufe', '0', { friendly_name: 'Vorwarnstufe', region_name: 'Stadt Mülheim an der Ruhr', warning_count: 0 }, undefined, 'advance_warning_level'],
    ],
  },
  untisDevice('leni', 'Leni Carlo'),
  untisDevice('tom', 'Tom Carlo'),
  // A Reolink doorbell: three streams, of which the page shows one, and its detections
  {
    id: 'dev-cam-haustur', name: 'Haustür', model: 'Reolink Video Doorbell', area: 'eingangstur', platform: 'reolink', entities: [
      ['camera.haustur_standardauflosung', 'idle', { friendly_name: 'Haustür Standardauflösung', entity_picture: still('#cbd5e1', '#64748b', '<rect x="380" y="60" width="160" height="300" fill="#e2e8f0"/><rect x="120" y="150" width="140" height="190" rx="8" fill="#1e293b"/>') }],
      ['camera.haustur_hochauflosung', 'idle', { friendly_name: 'Haustür Hochauflösung' }],
      ['camera.haustur_schnappschusse', 'idle', { friendly_name: 'Haustür Schnappschüsse' }],
      ['binary_sensor.haustur_person', 'off', { friendly_name: 'Haustür Person', ...MOTION }],
      ['binary_sensor.haustur_paket', 'off', { friendly_name: 'Haustür Paket', ...MOTION }],
      ['binary_sensor.haustur_besucher', 'off', { friendly_name: 'Haustür Besucher' }],
      ['binary_sensor.haustur_bewegung', 'off', { friendly_name: 'Haustür Bewegung', ...MOTION }],
      ['binary_sensor.haustur_schlafstatus', 'off', { friendly_name: 'Haustür Schlafstatus' }],
    ],
  },
  {
    id: 'dev-cam-terrasse', name: 'Terrasse', model: 'Argus 4', area: 'garten', platform: 'reolink', entities: [
      ['camera.terrasse', 'idle', { friendly_name: 'Terrasse', entity_picture: still('#334155', '#14532d', '<path d="M0 260 Q160 200 320 250 T640 230 V400 H0Z" fill="#166534"/><ellipse cx="300" cy="300" rx="40" ry="22" fill="#a16207"/>') }],
      ['binary_sensor.terrasse_tier', 'off', { friendly_name: 'Terrasse Tier', ...MOTION }],
      ['binary_sensor.terrasse_person', 'off', { friendly_name: 'Terrasse Person', ...MOTION }],
      ['light.terrasse_flutlicht', 'off', { friendly_name: 'Terrasse Flutlicht', supported_color_modes: ['onoff'] }],
    ],
  },
  {
    id: 'dev-cam-einfahrt', name: 'Einfahrt', model: 'RLC-810A', area: 'garage', platform: 'reolink', entities: [
      ['camera.einfahrt', 'idle', { friendly_name: 'Einfahrt', entity_picture: still('#e2e8f0', '#94a3b8', '<rect y="250" width="640" height="150" fill="#cbd5e1"/><rect x="60" y="120" width="120" height="160" fill="#78716c"/><circle cx="420" cy="320" r="18" fill="#57534e"/>') }],
      ['binary_sensor.einfahrt_person', 'off', { friendly_name: 'Einfahrt Person', ...MOTION }],
      ['binary_sensor.einfahrt_fahrzeug', 'off', { friendly_name: 'Einfahrt Fahrzeug', ...MOTION }],
    ],
  },
  {
    id: 'dev-cam-esszimmer', name: 'Esszimmer', model: 'E1 Zoom', area: 'esszimmer', platform: 'reolink', entities: [
      ['camera.esszimmer', 'idle', { friendly_name: 'Esszimmer', entity_picture: still('#f8fafc', '#d6d3d1', '<rect x="140" y="230" width="360" height="24" fill="#92400e"/><rect x="440" y="80" width="140" height="120" fill="#bae6fd"/>') }],
    ],
  },
  {
    id: 'dev-cam-flur', name: 'Flur', model: 'E1 Pro', area: 'flur', platform: 'reolink', entities: [
      ['camera.flur', 'idle', { friendly_name: 'Flur', entity_picture: still('#e7e5e4', '#a8a29e', '<rect x="250" y="70" width="140" height="300" fill="#f5f5f4"/><rect x="40" y="0" width="60" height="400" fill="#d6d3d1"/>') }],
      ['binary_sensor.flur_person', 'off', { friendly_name: 'Flur Person', ...MOTION }],
    ],
  },
  {
    id: 'dev-geschirrspuler', name: 'Geschirrspüler', model: 'SN53ES14VE', area: 'kuche', platform: 'home_connect', entities: [
      ['sensor.geschirrspuler_betriebszustand', 'run', { friendly_name: 'Geschirrspüler Betriebszustand', ...ENUM(['inactive', 'ready', 'delayedstart', 'run', 'pause', 'actionrequired', 'finished', 'error', 'aborting']) }],
      ['sensor.geschirrspuler_programm_fortschritt', '62', { friendly_name: 'Geschirrspüler Programm-Fortschritt', unit_of_measurement: '%' }],
      ['sensor.geschirrspuler_programm_endzeit', new Date(Date.now() + 48 * 60_000).toISOString(), { friendly_name: 'Geschirrspüler Programm-Endzeit', device_class: 'timestamp' }],
      ['select.geschirrspuler_aktives_programm', PROGRAMS[0]!, { friendly_name: 'Geschirrspüler Aktives Programm', options: PROGRAMS }],
      ['select.geschirrspuler_ausgewahltes_programm', PROGRAMS[0]!, { friendly_name: 'Geschirrspüler Ausgewähltes Programm', options: PROGRAMS }],
      ['sensor.geschirrspuler_tur', 'closed', { friendly_name: 'Geschirrspüler Tür', ...ENUM(['closed', 'locked', 'open']) }],
      ['sensor.geschirrspuler_salz_fast_leer', 'present', { friendly_name: 'Geschirrspüler Salz fast leer', ...ENUM(['confirmed', 'off', 'present']) }],
      ['sensor.geschirrspuler_klarspuler_fast_leer', 'off', { friendly_name: 'Geschirrspüler Klarspüler fast leer', ...ENUM(['confirmed', 'off', 'present']) }],
      ['switch.geschirrspuler_intensivzone', 'off', { friendly_name: 'Geschirrspüler Intensivzone' }],
      ['switch.geschirrspuler_halbe_beladung', 'off', { friendly_name: 'Geschirrspüler Halbe Beladung' }],
      ['switch.geschirrspuler_kindersicherung', 'on', { friendly_name: 'Geschirrspüler Kindersicherung' }],
      ['button.geschirrspuler_programm_stoppen', 'unknown', { friendly_name: 'Geschirrspüler Programm stoppen' }],
    ],
  },
  {
    id: 'dev-waschmaschine', name: 'Waschmaschine', area: 'waschkeller', platform: 'washdata', entities: [
      ['sensor.waschmaschine_zustand', 'finished', { friendly_name: 'Waschmaschine Zustand', ...ENUM(['off', 'idle', 'starting', 'running', 'paused', 'ending', 'finished', 'anti_wrinkle']) }],
      ['sensor.waschmaschine_fortschritt', '100', { friendly_name: 'Waschmaschine Fortschritt', unit_of_measurement: '%' }],
      ['sensor.waschmaschine_verbleibende_zeit', '0', { friendly_name: 'Waschmaschine Verbleibende Zeit', device_class: 'duration', unit_of_measurement: 'min' }],
      ['sensor.waschmaschine_programm', 'Baumwolle Long', { friendly_name: 'Waschmaschine Programm', ...ENUM(['Baumwolle Long', 'Feinwäsche', 'off']) }],
      ['sensor.waschmaschine_leistung', '0.4', { friendly_name: 'Waschmaschine Leistung', device_class: 'power', unit_of_measurement: 'W' }],
      ['sensor.waschmaschine_energie_des_letzten_zyklus', '0.84', { friendly_name: 'Waschmaschine Energie des letzten Zyklus', device_class: 'energy', unit_of_measurement: 'kWh' }],
      ['sensor.waschmaschine_energie_gesamt', '91.1', { friendly_name: 'Waschmaschine Energie gesamt', device_class: 'energy', state_class: 'total_increasing', unit_of_measurement: 'kWh' }],
      ['button.waschmaschine_zyklus_anhalten', 'unknown', { friendly_name: 'Waschmaschine Zyklus anhalten' }],
      ['button.waschmaschine_zyklus_fortsetzen', 'unknown', { friendly_name: 'Waschmaschine Zyklus fortsetzen' }],
    ],
  },
  // Only a smart plug: the dashboard gets it from `appliances:` in the harness config
  {
    id: 'dev-trockner', name: 'Trockner', area: 'waschkeller', platform: 'mqtt', entities: [
      ['switch.trockner', 'on', { friendly_name: 'Trockner', device_class: 'outlet' }],
      ['sensor.trockner_leistung', '820', { friendly_name: 'Trockner Leistung', device_class: 'power', unit_of_measurement: 'W' }],
      ['sensor.trockner_energie', '597600', { friendly_name: 'Trockner Energie', device_class: 'energy', state_class: 'total_increasing', unit_of_measurement: 'Wh' }],
    ],
  },
  // The kitchen's wall tablet as a voice satellite: its timer list (HA 2026.12) and its older "next timer" sensor
  {
    id: 'dev-wandtablet', name: 'Wandtablet', model: 'SM-X200', area: 'kuche', platform: 'esphome', entities: [
      ['timer_list.kuche_wandtablet_timer', '1', { friendly_name: 'Wandtablet Timer', supported_features: 63 }],
      ['sensor.kuche_wandtablet_vs_next_timer', new Date(Date.now() + 420_000).toISOString(), { friendly_name: 'Wandtablet Next timer', device_class: 'timestamp' }],
    ],
  },
  // A flashed Echo Dot as a voice satellite: its player, timer list, microphone and settings make one card
  {
    id: 'dev-echo', name: 'Echo Kinderzimmer', model: 'Echo Dot Gen 2', area: 'kinderzimmer', platform: 'esphome', entities: [
      ['assist_satellite.echo_kinderzimmer_assist_satellit', 'listening', { friendly_name: 'Echo Kinderzimmer Assist-Satellit' }],
      ['media_player.echo_kinderzimmer', 'playing', { friendly_name: 'Echo Kinderzimmer', media_title: 'Hey Jude', media_artist: 'The Beatles', volume_level: 0.4, supported_features: 16389 }],
      ['timer_list.echo_kinderzimmer_timer', '0', { friendly_name: 'Echo Kinderzimmer Timer', supported_features: 63 }],
      ['binary_sensor.echo_kinderzimmer_microphone_muted', 'off', { friendly_name: 'Echo Kinderzimmer Microphone Muted' }],
      ['sensor.echo_kinderzimmer_ambient_light', '42', { friendly_name: 'Echo Kinderzimmer Ambient Light', device_class: 'illuminance', unit_of_measurement: 'lx' }],
      ['select.echo_kinderzimmer_assistent', 'Home Assistant', { friendly_name: 'Echo Kinderzimmer Assistent', options: ['Home Assistant', 'Bevorzugt'] }],
      ['select.echo_kinderzimmer_aktivierungswort', 'Okay Nabu', { friendly_name: 'Echo Kinderzimmer Aktivierungswort', options: ['Okay Nabu', 'Hey Jarvis', 'Alexa'] }],
      ['select.echo_kinderzimmer_sprechpausen_erkennung', 'Standard', { friendly_name: 'Echo Kinderzimmer Sprechpausen-Erkennung', options: ['Entspannt', 'Standard', 'Aggressiv'] }],
    ],
  },
  // A coffee machine and a robot vacuum: many settings each, so each becomes one device card on its room page
  {
    id: 'dev-kaffee', name: 'Kaffeemaschine', model: 'EQ.700', area: 'kuche', platform: 'home_connect', entities: [
      ['switch.kaffeemaschine_power', 'on', { friendly_name: 'Kaffeemaschine Power', icon: 'mdi:coffee-maker-outline' }],
      ['select.kaffeemaschine_getrank', 'Cappuccino', { friendly_name: 'Kaffeemaschine Getränk', options: ['Espresso', 'Kaffee', 'Cappuccino', 'Latte'] }],
      ['select.kaffeemaschine_starke', 'Stark', { friendly_name: 'Kaffeemaschine Stärke', options: ['Sehr mild', 'Mild', 'Normal', 'Stark', 'Sehr stark', 'Doppelt'] }],
      ['number.kaffeemaschine_menge', '180', { friendly_name: 'Kaffeemaschine Menge', min: 40, max: 400, step: 10, unit_of_measurement: 'ml', mode: 'slider' }],
      ['button.kaffeemaschine_spulen', 'unknown', { friendly_name: 'Kaffeemaschine Spülen' }],
      ['sensor.kaffeemaschine_wasser', '62', { friendly_name: 'Kaffeemaschine Wasser', unit_of_measurement: '%' }],
      ['sensor.kaffeemaschine_bezuge', '7', { friendly_name: 'Kaffeemaschine Bezüge heute', unit_of_measurement: 'Tassen' }],
      ['binary_sensor.kaffeemaschine_schale', 'off', { friendly_name: 'Kaffeemaschine Tropfschale voll', device_class: 'problem' }],
    ],
  },
  {
    id: 'dev-sauger', name: 'Saugroboter', model: 'S8 Pro', area: 'flur', platform: 'roborock', entities: [
      ['vacuum.saugroboter', 'docked', { friendly_name: 'Saugroboter', supported_features: 14204 | 32, fan_speed: 'balanced', fan_speed_list: ['quiet', 'balanced', 'turbo', 'max'] }],
      ['select.saugroboter_saugstarke', 'balanced', { friendly_name: 'Saugroboter Saugstärke', options: ['quiet', 'balanced', 'turbo', 'max'] }],
      ['select.saugroboter_wischen', 'standard', { friendly_name: 'Saugroboter Wischen', options: ['off', 'low', 'standard', 'intense', 'deep'] }],
      ['button.saugroboter_lokalisieren', 'unknown', { friendly_name: 'Saugroboter Finden' }],
      ['sensor.saugroboter_akku', '87', { friendly_name: 'Saugroboter Akku', unit_of_measurement: '%', device_class: 'battery' }],
      ['sensor.saugroboter_flache', '42', { friendly_name: 'Saugroboter Fläche', unit_of_measurement: 'm²' }],
      ['sensor.saugroboter_dauer', '38', { friendly_name: 'Saugroboter Dauer', unit_of_measurement: 'min', device_class: 'duration' }],
    ],
  },
  // A water leak detector under the sink: dry, with its battery and temperature
  {
    id: 'dev-leck', name: 'Wassermelder Küche', area: 'kuche', platform: 'zha', entities: [
      ['binary_sensor.wassermelder_kuche', 'off', { friendly_name: 'Wassermelder Küche', device_class: 'moisture' }],
      ['sensor.wassermelder_kuche_batterie', '100', { friendly_name: 'Wassermelder Küche Batterie', device_class: 'battery', unit_of_measurement: '%' }],
      ['sensor.wassermelder_kuche_temperatur', '19.4', { friendly_name: 'Wassermelder Küche Temperatur', device_class: 'temperature', unit_of_measurement: '°C' }],
    ],
  },
  // PS5-MQTT: the console's power, and what the PSN account on it plays
  {
    id: 'dev-ps5', name: 'PS5 Kinderzimmer', area: 'kinderzimmer', platform: 'mqtt', entities: [
      ['switch.ps5_kinderzimmer_power', 'on', { friendly_name: 'PS5 Kinderzimmer power', icon: 'mdi:sony-playstation' }],
      ['sensor.ps5_kinderzimmer_activity', 'playing', { friendly_name: 'PS5 Kinderzimmer activity', power: 'AWAKE', device_status: 'online', activity: 'playing', players: ['Mango-YX'], title_name: 'Astro Bot' }],
    ],
  },
  {
    id: 'dev-tv', name: 'TV-Wohnzimmer', model: 'Philips UHD Android TV', area: 'wohnzimmer', platform: 'androidtv_remote', entities: [
      ['media_player.tv_wohnzimmer', 'on', { friendly_name: 'TV-Wohnzimmer', device_class: 'tv', app_id: 'com.google.android.youtube.tv', app_name: 'YouTube', volume_level: 0.3, is_volume_muted: false, supported_features: 153529 }],
      ['remote.tv_wohnzimmer', 'on', { friendly_name: 'TV-Wohnzimmer Remote' }],
    ],
  },
  // A measuring plug: its power and energy belong on its tile, not under the room's sensors
  {
    id: 'dev-plug', name: 'Steckdose Kaffeemaschine', model: 'GRILLPLATS Plug', area: 'kuche', platform: 'matter', entities: [
      ['switch.steckdose_kaffeemaschine', 'on', { friendly_name: 'Steckdose Kaffeemaschine', device_class: 'outlet' }],
      ['sensor.steckdose_kaffeemaschine_leistung', '1240.5', { friendly_name: 'Steckdose Kaffeemaschine Leistung', device_class: 'power', unit_of_measurement: 'W', state_class: 'measurement' }],
      ['sensor.steckdose_kaffeemaschine_energie', '12.48', { friendly_name: 'Steckdose Kaffeemaschine Energie', device_class: 'energy', unit_of_measurement: 'kWh', state_class: 'total_increasing' }],
      ['sensor.steckdose_kaffeemaschine_spannung', '231', { friendly_name: 'Steckdose Kaffeemaschine Spannung', device_class: 'voltage', unit_of_measurement: 'V' }],
    ],
  },
  // Printers: a Brother laser with toner, drums and wear parts, an Epson inkjet over IPP with its own low level
  {
    id: 'dev-brother', name: 'Drucker', model: 'MFC-L3750CDW', area: 'buro_keller', platform: 'brother', entities: [
      ['sensor.mfc_l3750cdw_status', 'bitte warten', { friendly_name: 'Drucker Status' }, undefined, 'status'],
      ['sensor.mfc_l3750cdw_druckerstatus', 'idle', { friendly_name: 'Drucker', device_class: 'enum', options: ['idle', 'printing', 'stopped'] }, 'ipp'],
      ['sensor.mfc_l3750cdw_verbleibender_schwarz_toner', '92', { friendly_name: 'Drucker Schwarz-Toner', unit_of_measurement: '%', state_class: 'measurement' }, undefined, 'black_toner_remaining'],
      ['sensor.mfc_l3750cdw_verbleibender_cyan_toner', '54', { friendly_name: 'Drucker Cyan-Toner', unit_of_measurement: '%', state_class: 'measurement' }, undefined, 'cyan_toner_remaining'],
      ['sensor.mfc_l3750cdw_verbleibender_magenta_toner', '8', { friendly_name: 'Drucker Magenta-Toner', unit_of_measurement: '%', state_class: 'measurement' }, undefined, 'magenta_toner_remaining'],
      ['sensor.mfc_l3750cdw_verbleibender_gelb_toner', '49', { friendly_name: 'Drucker Gelb-Toner', unit_of_measurement: '%', state_class: 'measurement' }, undefined, 'yellow_toner_remaining'],
      ['sensor.mfc_l3750cdw_restlebensdauer_der_schwarz_trommel', '54', { friendly_name: 'Drucker Lebensdauer Schwarz-Trommel', unit_of_measurement: '%', state_class: 'measurement' }, undefined, 'black_drum_remaining_life'],
      ['sensor.mfc_l3750cdw_restlebensdauer_der_cyan_trommel', '54', { friendly_name: 'Drucker Lebensdauer Cyan-Trommel', unit_of_measurement: '%', state_class: 'measurement' }, undefined, 'cyan_drum_remaining_life'],
      ['sensor.mfc_l3750cdw_restlebensdauer_der_magenta_trommel', '54', { friendly_name: 'Drucker Lebensdauer Magenta-Trommel', unit_of_measurement: '%', state_class: 'measurement' }, undefined, 'magenta_drum_remaining_life'],
      ['sensor.mfc_l3750cdw_restlebensdauer_der_gelb_trommel', '54', { friendly_name: 'Drucker Lebensdauer Gelb-Trommel', unit_of_measurement: '%', state_class: 'measurement' }, undefined, 'yellow_drum_remaining_life'],
      ['sensor.mfc_l3750cdw_cyan_trommel_restseiten', '9658', { friendly_name: 'Drucker Restseiten Cyan-Trommel', unit_of_measurement: 'pages' }, undefined, 'cyan_drum_remaining_pages'],
      ['sensor.mfc_l3750cdw_restlebensdauer_der_bandeinheit', '87', { friendly_name: 'Drucker Lebensdauer Bandeinheit', unit_of_measurement: '%', state_class: 'measurement' }, undefined, 'belt_unit_remaining_life'],
      ['sensor.mfc_l3750cdw_restlebensdauer_der_fixiereinheit', '84', { friendly_name: 'Drucker Lebensdauer Fixiereinheit', unit_of_measurement: '%', state_class: 'measurement' }, undefined, 'fuser_remaining_life'],
      ['sensor.mfc_l3750cdw_restlebensdauer_des_pf_kit_1', '85', { friendly_name: 'Drucker Lebensdauer PF-Kit 1', unit_of_measurement: '%', state_class: 'measurement' }, undefined, 'pf_kit_1_remaining_life'],
      ['binary_sensor.mfc_l3750cdw_kein_papier', 'on', { friendly_name: 'Drucker Kein Papier', device_class: 'problem' }, 'ipp'],
      ['binary_sensor.mfc_l3750cdw_papierstau', 'off', { friendly_name: 'Drucker Papierstau', device_class: 'problem' }, 'ipp'],
    ],
  },
  {
    id: 'dev-epson', name: 'Drucker', model: 'WF-3820 Series', area: 'buro_keller', platform: 'ipp', entities: [
      ['sensor.epson_wf_3820_series', 'printing', { friendly_name: 'Drucker', device_class: 'enum', options: ['idle', 'printing', 'stopped'] }, undefined, 'printer'],
      ['sensor.epson_wf_3820_series_black_ink', '73', { friendly_name: 'Drucker Black ink', unit_of_measurement: '%', marker_type: 'ink-cartridge', marker_low_level: 15, marker_high_level: 100 }],
      ['sensor.epson_wf_3820_series_cyan_ink', '12', { friendly_name: 'Drucker Cyan ink', unit_of_measurement: '%', marker_type: 'ink-cartridge', marker_low_level: 15, marker_high_level: 100 }],
      ['sensor.epson_wf_3820_series_magenta_ink', '42', { friendly_name: 'Drucker Magenta ink', unit_of_measurement: '%', marker_type: 'ink-cartridge', marker_low_level: 15, marker_high_level: 100 }],
      ['sensor.epson_wf_3820_series_yellow_ink', '82', { friendly_name: 'Drucker Yellow ink', unit_of_measurement: '%', marker_type: 'ink-cartridge', marker_low_level: 15, marker_high_level: 100 }],
    ],
  },
  // Versatile Thermostat over a radiator valve: presets, regulation, window and the follow switch
  {
    id: 'dev-vtherm-schlafzimmer', name: 'VThermostat Schlafzimmer', area: 'schlafzimmer', platform: 'versatile_thermostat', entities: [
      ['climate.vthermostat_schlafzimmer', 'heat', {
        friendly_name: 'Heizung', current_temperature: 18.2, temperature: 21, hvac_action: 'heating', hvac_mode: 'heat', hvac_modes: ['off', 'heat'], target_temp_step: 0.5, min_temp: 7, max_temp: 30,
        preset_modes: ['none', 'frost', 'eco', 'comfort', 'boost'], preset_mode: 'comfort', ema_temp: 18.3,
        preset_temperatures: { frost_temp: 7, eco_temp: 19, comfort_temp: 21, boost_temp: 24 },
        is_over_climate: true, regulated_target_temperature: 23, is_window_configured: true,
        window_manager: { window_state: 'off', window_auto_state: 'unavailable' }, safety_manager: { safety_state: 'off' },
        specific_states: { temperature_slope: 0.39 },
      }],
      ['sensor.vthermostat_schlafzimmer_ema_temperatur', '18.3', { friendly_name: 'Heizung EMA-Temperatur', device_class: 'temperature', unit_of_measurement: '°C', state_class: 'measurement' }],
      ['sensor.vthermostat_schlafzimmer_geregelte_temperatur', '23.0', { friendly_name: 'Heizung Geregelte Temperatur', device_class: 'temperature', unit_of_measurement: '°C' }],
      ['switch.vthermostat_schlafzimmer_follow_underlying_temp_change', 'on', { friendly_name: 'Heizung Follow underlying temp change' }],
    ],
  },
  // The same TV over ADB, which the dashboard leaves out
  {
    id: 'dev-tv-adb', name: 'TV-Wohnzimmer (ADB)', area: 'wohnzimmer', platform: 'androidtv', entities: [
      ['media_player.tv_wohnzimmer_adb', 'off', { friendly_name: 'TV-Wohnzimmer (ADB)', device_class: 'tv', supported_features: 23997 }],
      ['remote.tv_wohnzimmer_adb', 'unknown', { friendly_name: 'TV-Wohnzimmer (ADB)' }],
    ],
  },
]

const extras: HassEntity[] = [
  { entity_id: 'automation.flur_licht', state: 'on', attributes: { friendly_name: 'Licht im Flur', last_triggered: new Date(Date.now() - 320000).toISOString() } },
  { entity_id: 'input_number.ziel', state: '21.5', attributes: { friendly_name: 'Zieltemperatur', min: 16, max: 26, step: 0.5, mode: 'box', unit_of_measurement: '°C' } },
  { entity_id: 'input_select.modus', state: 'Tag', attributes: { friendly_name: 'Hausmodus', options: ['Tag', 'Nacht', 'Urlaub'] } },
  { entity_id: 'input_datetime.wecker', state: '2026-12-20 07:30:00', attributes: { friendly_name: 'Wecker', has_time: true, has_date: true } },
  { entity_id: 'text.gruss', state: 'Willkommen', attributes: { friendly_name: 'Begrüßung', min: 2, max: 32, pattern: '[A-Za-z ]+' } },
  { entity_id: 'input_button.klingel', state: 'unknown', attributes: { friendly_name: 'Klingel', icon: 'mdi:bell' } },
  { entity_id: 'counter.kaffee', state: '4', attributes: { friendly_name: 'Tassen Kaffee', minimum: 0 } },
  { entity_id: 'siren.flur', state: 'off', attributes: { friendly_name: 'Sirene', supported_features: 15, available_tones: ['Alarm', 'Gong'] } },
  { entity_id: 'media_player.studio', state: 'playing', attributes: { friendly_name: 'Studio', media_title: 'Teardrop', media_artist: 'Massive Attack',
    entity_picture: cover(280, 'Mezzanine'), supported_features: 18877, volume_level: 0.36, source: 'Radio', source_list: ['Radio', 'Bluetooth'] } },
  { entity_id: 'sensor.flur_batterie', state: '9', attributes: { friendly_name: 'Flur Bewegungsmelder Batterie', device_class: 'battery', unit_of_measurement: '%' } },
  { entity_id: 'script.gute_nacht', state: 'off', attributes: { friendly_name: 'Gute Nacht', icon: 'mdi:weather-night', last_triggered: new Date(Date.now() - 15 * 3600_000).toISOString() } },
  { entity_id: 'sensor.kuche_fenster_batterie', state: '34', attributes: { friendly_name: 'Küche Fenster Batterie', device_class: 'battery', unit_of_measurement: '%' } },
  { entity_id: 'update.zigbee_router', state: 'on', attributes: { friendly_name: 'Zigbee Router Firmware', installed_version: '1.2.0', latest_version: '1.3.1',
    title: 'Zigbee Router', supported_features: 5, release_summary: 'Stabilere Verbindungen und kürzere Reaktionszeiten.', release_url: 'https://www.home-assistant.io/blog/' } },
  { entity_id: 'sensor.netz_leistung', state: '4.12', attributes: { friendly_name: 'Netz Leistung', device_class: 'power', unit_of_measurement: 'kW' } },
  { entity_id: 'sensor.pv_leistung', state: '860', attributes: { friendly_name: 'PV Leistung', device_class: 'power', unit_of_measurement: 'W' } },
  { entity_id: 'person.frank', state: 'home', last_changed: new Date(Date.now() - 3600000).toISOString(), attributes: { friendly_name: 'Frank Carlo', source: 'device_tracker.pixel_8',
    entity_picture: still('#94a3b8', '#475569', '<circle cx="320" cy="145" r="85" fill="#fed7aa"/><circle cx="320" cy="398" r="154" fill="#1e293b"/>'), device_trackers: ['device_tracker.pixel_8', 'device_tracker.iphone_15', 'device_tracker.pixel_watch_4'] } },
  { entity_id: 'person.leni', state: 'not_home', attributes: { friendly_name: 'Leni', device_trackers: ['device_tracker.galaxy_a35'] } },
  // A voice for announcements
  { entity_id: 'tts.openai_tts', state: 'unknown', attributes: { friendly_name: 'OpenAI TTS' } },
  { entity_id: 'ai_task.openai_ai_task', state: 'unknown', attributes: { friendly_name: 'OpenAI AI Task' } },
  { entity_id: 'alarm_control_panel.haus', state: 'armed_home', attributes: { friendly_name: 'Alarmanlage', supported_features: 55, code_format: 'number' } },
  {
    entity_id: 'weather.home', state: 'partlycloudy', attributes: {
      friendly_name: 'Zuhause', temperature: 11.2, temperature_unit: '°C', apparent_temperature: 8.6, humidity: 74, pressure: 1018, pressure_unit: 'hPa',
      wind_speed: 14.4, wind_speed_unit: 'km/h', wind_bearing: 230, visibility: 10, visibility_unit: 'km', supported_features: 3,
    },
  },
  // A weather station at the house, ?sensors uses it in the weather card
  { entity_id: 'sensor.aussen_temperatur', state: '9.4', attributes: { friendly_name: 'Außen Temperatur', device_class: 'temperature', unit_of_measurement: '°C' } },
  { entity_id: 'sensor.aussen_luftfeuchte', state: '81', attributes: { friendly_name: 'Außen Luftfeuchte', device_class: 'humidity', unit_of_measurement: '%' } },
  { entity_id: 'sensor.aussen_helligkeit', state: '2920', attributes: { friendly_name: 'Außen Helligkeit', device_class: 'illuminance', unit_of_measurement: 'lx' } },
  { entity_id: 'sensor.aussen_regen', state: '0.4', attributes: { friendly_name: 'Außen Regen', device_class: 'precipitation_intensity', unit_of_measurement: 'mm/h' } },
  { entity_id: 'calendar.familie', state: 'off', attributes: { friendly_name: 'Familie', supported_features: 7 } },
  { entity_id: 'calendar.abfall', state: 'off', attributes: { friendly_name: 'Abfall', supported_features: 3 } },
  { entity_id: 'calendar.feiertage', state: 'off', attributes: { friendly_name: 'Feiertage' } },
  { entity_id: 'calendar.dhl_zustellungen', state: 'off', attributes: { friendly_name: 'DHL Zustellungen' } },
  // Frank's own calendar: the calendar's people view gives him a column of his own
  { entity_id: 'calendar.frank_arbeit', state: 'off', attributes: { friendly_name: 'Frank Arbeit', supported_features: 7 } },
  // NINA keeps one binary sensor per warning slot; ?warn=on fills the first
  { entity_id: 'binary_sensor.warning_mulheim_1', state: 'off', attributes: { friendly_name: 'Warnung Mülheim 1', device_class: 'safety' } },
  { entity_id: 'binary_sensor.warning_mulheim_2', state: 'off', attributes: { friendly_name: 'Warnung Mülheim 2', device_class: 'safety' } },
]

/** Today's detections as the recorder keeps them: off, then on and off again for each one, minutes ago */
function cameraHistory(since: number, ids: string[]) {
  const seen: [entity: string, minutesAgo: number][] = [
    ['binary_sensor.flur_person', 72], ['binary_sensor.einfahrt_person', 140], ['binary_sensor.einfahrt_fahrzeug', 141],
    ['binary_sensor.terrasse_tier', 210], ['binary_sensor.haustur_bewegung', 330], ['binary_sensor.haustur_paket', 329],
    ['binary_sensor.haustur_besucher', 331], ['binary_sensor.haustur_person', 420], ['binary_sensor.terrasse_person', 500],
    ['binary_sensor.haustur_bewegung', 6],
  ]
  const now = Date.now()
  const out: Record<string, { s: string; lu: number }[]> = {}
  if (ids.includes('sensor.wohnzimmer_temperatur')) {
    out['sensor.wohnzimmer_temperatur'] = Array.from({ length: Math.ceil((now - since) / 600_000) }, (_, i) => ({
      s: (21.3 + 1.4 * Math.sin(i / 23) + 0.25 * Math.sin(i / 4)).toFixed(2), lu: (since + i * 600_000) / 1000,
    }))
  }
  if (ids.includes('sensor.pixel_8_next_alarm')) {
    out['sensor.pixel_8_next_alarm'] = [12, 4, 1].map(h => ({ s: new Date(now + h * 3600_000).toISOString(), lu: now / 1000 - h * 3600 }))
  }
  // Leni came home with the person detection 420 minutes ago, Tom rang 331 minutes ago
  if (ids.includes('input_text.gesicht_haustur')) {
    out['input_text.gesicht_haustur'] = [{ s: 'Leni', lu: since / 1000 }, ...[[420, 'Leni'], [331, 'Tom']].flatMap(([ago, name]) => {
      const at = (now - (ago as number) * 60_000) / 1000
      return at * 1000 < since ? [] : [{ s: '', lu: at + 2 }, { s: name as string, lu: at + 4 }]
    })]
  }
  // Everything else switched a few times today, so the pages' activity lists have something to show
  const pairs: Record<string, [string, string]> = { light: ['on', 'off'], switch: ['on', 'off'], cover: ['open', 'closed'], lock: ['unlocked', 'locked'], binary_sensor: ['on', 'off'] }
  const day: Record<string, [from: number, to: number][]> = {
    'binary_sensor.schlafzimmer_praesenz': [[-11, -3.5]],
    'binary_sensor.bad_bewegung': [[-3.4, -3.1], [-1.2, -1.1], [-0.5, -0.45]],
    'binary_sensor.kuche_bewegung': [[-3, -2.2], [-1.6, -1.5], [-0.9, -0.6]],
    'binary_sensor.wohnzimmer_praesenz': [[-6.5, -5.8], [-2, -1.25], [-0.4, 0]],
    'binary_sensor.flur_bewegung': [[-3.5, -3.45], [-2.25, -2.2], [-0.42, -0.38], [-0.02, 0]],
  }
  for (const [id, stretches] of Object.entries(day)) {
    if (!ids.includes(id)) continue
    const at = (h: number) => Math.max(since, now + h * 3_600_000) / 1000
    out[id] = [{ s: 'off', lu: since / 1000 }, ...stretches.flatMap(([a, b]) => b >= 0 ? [{ s: 'on', lu: at(a) }] : [{ s: 'on', lu: at(a) }, { s: 'off', lu: at(b) }])]
  }
  for (const [i, id] of ids.entries()) {
    if (out[id]) continue
    const pair = pairs[id.split('.')[0]!]
    if (!pair || seen.some(([e]) => e === id)) continue
    const rows = [{ s: pair[1], lu: since / 1000 }]
    for (let k = 3; k >= 0; k--) {
      const at = now - ((i * 37 + k * 140) % 900 + 5) * 60_000
      if (at < since || at / 1000 <= rows[rows.length - 1]!.lu) continue
      rows.push({ s: pair[0], lu: at / 1000 }, { s: pair[1], lu: at / 1000 + 600 })
    }
    out[id] = rows.filter(r => r.lu * 1000 <= now)
  }
  for (const id of ids) {
    if (out[id]) continue
    const rows = [{ s: 'off', lu: since / 1000 }]
    for (const [, ago] of seen.filter(([e]) => e === id).sort((a, b) => b[1] - a[1])) {
      const at = now - ago * 60_000
      if (at < since) continue
      rows.push({ s: 'on', lu: at / 1000 }, { s: 'off', lu: at / 1000 + 40 })
    }
    out[id] = rows
  }
  return out
}

// Heating plans as HA's schedule helpers keep them; the Bäder plan belongs to the bathroom, the others to no room
const WEEK = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const
type MockBlock = { from: string; to: string }
type MockSchedule = { id: string; name: string; icon: string } & Partial<Record<(typeof WEEK)[number], MockBlock[]>>
const everyDay = (blocks: MockBlock[], weekend = blocks) => Object.fromEntries(WEEK.map((d, i) => [d, i < 5 ? blocks : weekend]))
const scheduleItems: MockSchedule[] = [
  { id: 'heizplan_wohnbereich', name: 'Heizplan Wohnbereich', icon: 'mdi:sofa', ...everyDay([{ from: '07:30:00', to: '22:30:00' }]) },
  { id: 'heizplan_bader', name: 'Heizplan Bäder', icon: 'mdi:shower',
    ...everyDay([{ from: '05:30:00', to: '08:00:00' }, { from: '19:00:00', to: '21:30:00' }], [{ from: '07:00:00', to: '10:00:00' }, { from: '19:00:00', to: '21:30:00' }]) },
  { id: 'heizplan_boost_morgen', name: 'Heizplan Boost Morgen', icon: 'mdi:rocket-launch-outline', ...everyDay([{ from: '05:30:00', to: '08:00:00' }], []) },
]
const SCHEDULE_AREAS: Record<string, string> = { heizplan_bader: 'bad' }

/** On inside a block; the next start or end as next_event */
function scheduleState(item: MockSchedule, now = new Date()) {
  const minutes = (t: string) => { const [h, m] = t.split(':').map(Number); return h! * 60 + m! }
  const at = (offset: number, m: number) => { const d = new Date(now); d.setDate(d.getDate() + offset); d.setHours(0, m, 0, 0); return d }
  const today = (now.getDay() + 6) % 7
  const nowM = now.getHours() * 60 + now.getMinutes()
  const blocksOn = (offset: number) => (item[WEEK[(today + offset) % 7]!] ?? []).map(b => [minutes(b.from), minutes(b.to)] as const)
  const on = blocksOn(0).some(([f, t]) => f <= nowM && nowM < t)
  for (let offset = 0; offset < 8; offset++) {
    for (const [f, t] of blocksOn(offset)) {
      const edge = on ? t : f
      if (offset > 0 || edge > nowM) return { state: on ? 'on' : 'off', next_event: at(offset, edge).toISOString() }
    }
  }
  return { state: on ? 'on' : 'off', next_event: undefined }
}

function scheduleEntity(item: MockSchedule): HassEntity {
  const { state, next_event } = scheduleState(item)
  return { entity_id: `schedule.${item.id}`, state, attributes: { friendly_name: item.name, icon: item.icon, editable: true, ...(next_event ? { next_event } : {}) } }
}

// Preset Heating Schedule (?heating=preset in the harness): three zones switching presets, a boost window on
// weekday mornings; the living room was turned by hand
const psWeek = (weekday: PsBlock[], weekend = weekday) => Object.fromEntries(PS_DAYS.map((d, i) => [d, i < 5 ? weekday : weekend]))
const psZones: PsZone[] = [
  { id: 'wohnbereich', name: 'Wohnbereich', icon: 'mdi:sofa', thermostats: ['climate.wohnzimmer'], boost: true, enabled: true,
    week: psWeek([{ start: 0, preset: 'eco' }, { start: 450, preset: 'comfort' }, { start: 1350, preset: 'eco' }]) },
  { id: 'bader', name: 'Bäder', icon: 'mdi:shower', thermostats: ['climate.bad'], boost: true, enabled: true,
    week: psWeek([{ start: 0, preset: 'eco' }, { start: 330, preset: 'comfort' }, { start: 480, preset: 'eco' }, { start: 1140, preset: 'comfort' }, { start: 1290, preset: 'eco' }],
      [{ start: 0, preset: 'eco' }, { start: 420, preset: 'comfort' }, { start: 600, preset: 'eco' }, { start: 1140, preset: 'comfort' }, { start: 1290, preset: 'eco' }]) },
  { id: 'schlafzimmer', name: 'Schlafzimmer', icon: 'mdi:bed', thermostats: ['climate.vthermostat_schlafzimmer'], boost: false, enabled: true,
    week: psWeek([{ start: 0, preset: 'comfort' }, { start: 480, preset: 'eco' }, { start: 1260, preset: 'comfort' }],
      [{ start: 0, preset: 'comfort' }, { start: 600, preset: 'eco' }, { start: 1260, preset: 'comfort' }]) },
]
const psBoost: PsState['boost'] = { enabled: true, week: Object.fromEntries(PS_DAYS.map((d, i) => [d, i < 5 ? [{ start: 330, end: 480 }] : []])) }
const PS_MANUAL = 'climate.wohnzimmer'

/** What a zone wants now and when that changes, looking up to a week ahead */
function psNow(zone: PsZone, now = new Date()) {
  const runsOn = (offset: number) => {
    const day = new Date(now); day.setDate(day.getDate() + offset)
    const name = psDayOf(day)
    return effectiveRuns(zone.week[name], zone.boost && psBoost.enabled ? psBoost.week[name] : [])
  }
  const minutes = now.getHours() * 60 + now.getMinutes()
  const current = runsOn(0).find(r => r.from <= minutes && minutes < r.to)!
  for (let offset = 0; offset < 8; offset++) {
    for (const r of runsOn(offset)) {
      if ((offset === 0 && r.from <= minutes) || r.preset === current.preset) continue
      const at = new Date(now); at.setDate(at.getDate() + offset); at.setHours(0, r.from, 0, 0)
      return { preset: current.preset, next_change: at.toISOString(), next_preset: r.preset }
    }
  }
  return { preset: current.preset, next_change: null, next_preset: null }
}

function psState(): PsState {
  const until = new Date(Date.now() + 95 * 60_000).toISOString()
  return {
    active: true, boost: psBoost, zones: psZones,
    thermostats: Object.fromEntries(psZones.flatMap(z => z.thermostats.map(id => [id, {
      entity_id: id, zone: z.id, preset: id === PS_MANUAL ? 'none' : psNow(z).preset, available: true,
      hold: id === PS_MANUAL ? 'manual' as const : null, until: id === PS_MANUAL ? until : null,
    }]))),
  }
}

function addPresetSchedule(states: Record<string, HassEntity>, entities: HomeAssistant['entities']) {
  const add = (entity_id: string, state: string, attributes: Record<string, unknown>, translation_key: string) => {
    states[entity_id] = { entity_id, state, attributes, last_changed: new Date(Date.now() - 30 * 60_000).toISOString() }
    entities[entity_id] = { entity_id, platform: 'preset_schedule', translation_key, labels: [] }
  }
  for (const zone of psZones) {
    const { preset, next_change, next_preset } = psNow(zone)
    const manual = zone.thermostats.filter(c => c === PS_MANUAL)
    add(`sensor.${zone.id}_preset`, preset, {
      friendly_name: `${zone.name} Preset`, options: ['frost', 'eco', 'comfort', 'boost'], device_class: 'enum',
      next_change, next_preset, thermostats: zone.thermostats, manual, kept: [], boost: zone.boost,
    }, 'preset')
  }
  add('switch.preset_heating_schedule_thermostate_steuern', 'on', { friendly_name: 'Preset Heating Schedule Thermostate steuern' }, 'control')
  add('switch.preset_heating_schedule_boost_fenster', 'on', { friendly_name: 'Preset Heating Schedule Boost-Fenster' }, 'boost')
  add('select.preset_heating_schedule_anwesenheitsmodus', 'auto', { friendly_name: 'Preset Heating Schedule Anwesenheitsmodus', options: ['auto', 'home', 'away'] }, 'presence_mode')
  add('sensor.preset_heating_schedule_anwesenheit', 'home', { friendly_name: 'Preset Heating Schedule Anwesenheit', options: ['home', 'away'], device_class: 'enum' }, 'presence')
}

export function createHass(dark: boolean, options: { presetSchedule?: boolean } = {}): HomeAssistant {
  const states: Record<string, HassEntity> = {}
  const entities: HomeAssistant['entities'] = {}
  for (const [entity_id, state, attributes, area] of defs) {
    // The living room window has stood open a while: on a cold day the openings chip turns red
    const minutesAgo = entity_id === 'media_player.kuche_radio' ? 2 : entity_id === 'binary_sensor.wohnzimmer_fenster' ? 47 : 10
    states[entity_id] = { entity_id, state, attributes, last_changed: new Date(Date.now() - minutesAgo * 60_000).toISOString() }
    entities[entity_id] = { entity_id, area_id: area, labels: [] }
  }
  for (const [entity_id, state, attributes, area] of musicDefs) {
    states[entity_id] = { entity_id, state, attributes, last_changed: new Date(Date.now() - 4 * 60_000).toISOString() }
    entities[entity_id] = { entity_id, area_id: area || null, labels: [], platform: entity_id.includes('spotify') ? 'spotify' : entity_id.endsWith('_raw') ? 'sonos' : 'music_assistant' }
  }
  // The shopping list integration has one list; Local To-do lists can be deleted on their own
  entities['todo.einkauf']!.platform = 'shopping_list'
  entities['todo.werkstatt']!.platform = 'local_todo'
  // ?labels=technik hides these
  entities['switch.kuche_kaffee']!.labels = ['technik']
  entities['sensor.buro_keller_leistung']!.labels = ['technik']
  const devices: HomeAssistant['devices'] = {}
  for (const d of deviceDefs) {
    devices[d.id] = { id: d.id, name: d.name, model: d.model ?? null, area_id: d.area }
    for (const [entity_id, state, attributes, platform, translationKey] of d.entities) {
      states[entity_id] = { entity_id, state, attributes, last_changed: new Date(Date.now() - 20 * 60_000).toISOString() }
      entities[entity_id] = { entity_id, device_id: d.id, platform: platform ?? d.platform, labels: [], ...(translationKey ? { translation_key: translationKey } : {}) }
    }
  }
  for (const id of ['select.echo_kinderzimmer_assistent', 'select.echo_kinderzimmer_aktivierungswort', 'select.echo_kinderzimmer_sprechpausen_erkennung']) entities[id]!.entity_category = 'config'
  // Mia's school has no WebUntis: her timetable is a calendar typed in by hand, in the children's room
  states['calendar.stundenplan_mia'] = { ...calendarState('calendar.stundenplan_mia', 'Stundenplan Mia'), last_changed: new Date(Date.now() - 20 * 60_000).toISOString() }
  entities['calendar.stundenplan_mia'] = { entity_id: 'calendar.stundenplan_mia', area_id: 'kinderzimmer', labels: [] }
  // A speaker twice: Music Assistant's player and Sonos' own, which plays a story from the Sonos app
  devices['dev-ma-wohnzimmer'] = { id: 'dev-ma-wohnzimmer', name: 'Wohnzimmer', model: 'Sonos One', area_id: 'wohnzimmer', identifiers: [['music_assistant', 'RINCON_48A6B8DD8E0001400']] }
  devices['dev-sonos-wohnzimmer'] = { id: 'dev-sonos-wohnzimmer', name: 'Wohnzimmer', model: 'Sonos One', area_id: 'wohnzimmer', identifiers: [['sonos', 'RINCON_48A6B8DD8E0001400']] }
  entities['media_player.ma_wohnzimmer']!.device_id = 'dev-ma-wohnzimmer'
  states['media_player.wohnzimmer_lautsprecher'] = {
    entity_id: 'media_player.wohnzimmer_lautsprecher', state: 'playing', last_changed: new Date(Date.now() - 60_000).toISOString(),
    attributes: { friendly_name: 'Lautsprecher', media_title: 'Kapitel 07 – Ein Tag am Meer', media_artist: 'Hörspiel', media_album_name: 'Folge 12', supported_features: 8321599, volume_level: 0.25 },
  }
  entities['media_player.wohnzimmer_lautsprecher'] = { entity_id: 'media_player.wohnzimmer_lautsprecher', device_id: 'dev-sonos-wohnzimmer', platform: 'sonos', labels: [] }
  // Readings HA keeps hourly statistics for, as real sensors declare it
  const MEASURED = ['temperature', 'humidity', 'carbon_dioxide', 'power', 'pressure', 'illuminance', 'battery']
  for (const e of Object.values(states)) {
    if (e.entity_id.startsWith('sensor.') && MEASURED.includes(e.attributes.device_class) && Number.isFinite(Number(e.state)) && !e.attributes.state_class) {
      e.attributes = { ...e.attributes, state_class: 'measurement' }
    }
  }
  for (const item of scheduleItems) {
    states[`schedule.${item.id}`] = scheduleEntity(item)
    entities[`schedule.${item.id}`] = { entity_id: `schedule.${item.id}`, area_id: SCHEDULE_AREAS[item.id] ?? null, labels: [] }
  }
  if (options.presetSchedule) addPresetSchedule(states, entities)
  // Area Occupancy Detection in the living room: occupied, watching TV
  devices['dev-aod-wohnzimmer'] = { id: 'dev-aod-wohnzimmer', name: 'Belegung', model: 'Area Occupancy Detector', area_id: 'wohnzimmer' }
  const aod = (entity_id: string, state: string, attributes: Record<string, unknown>, translation_key: string, entity_category?: string) => {
    states[entity_id] = { entity_id, state, attributes }
    entities[entity_id] = { entity_id, platform: 'area_occupancy', translation_key, device_id: 'dev-aod-wohnzimmer', labels: [], ...(entity_category ? { entity_category } : {}) }
  }
  aod('binary_sensor.wohnzimmer_belegung', 'on', { friendly_name: 'Belegung Belegungsstatus', device_class: 'occupancy' }, 'occupancy_status')
  aod('sensor.wohnzimmer_belegungswahrscheinlichkeit', '72.4', { friendly_name: 'Belegung Belegungswahrscheinlichkeit', unit_of_measurement: '%' }, 'occupancy_probability')
  aod('sensor.wohnzimmer_aktivitat', 'watching_tv', { friendly_name: 'Belegung Erkannte Aktivität', device_class: 'enum' }, 'detected_activity')
  aod('number.wohnzimmer_schwellenwert', '50', { friendly_name: 'Belegung Belegungsschwellenwert', min: 1, max: 100, step: 1, unit_of_measurement: '%' }, 'threshold', 'config')
  aod('sensor.wohnzimmer_hinweise', '5', { friendly_name: 'Belegung Hinweise' }, 'evidence', 'diagnostic')
  aod('sensor.wohnzimmer_aktivitatskonfidenz', '48.3', { friendly_name: 'Belegung Aktivitätskonfidenz', unit_of_measurement: '%' }, 'activity_confidence', 'diagnostic')
  for (const e of extras) {
    states[e.entity_id] = e
    entities[e.entity_id] = { entity_id: e.entity_id, entity_category: e.entity_id.startsWith('sensor.') ? 'diagnostic' : null }
  }

  const hass: HomeAssistant = {
    states,
    entities,
    devices,
    areas: {
      wohnzimmer: { area_id: 'wohnzimmer', name: 'Wohnzimmer', icon: 'mdi:sofa', floor_id: 'eg', picture: still('#57534e', '#292524', '<rect x="60" y="230" width="380" height="110" rx="18" fill="#a8a29e"/><rect x="80" y="200" width="120" height="50" rx="14" fill="#d6d3d1"/><rect x="470" y="70" width="120" height="170" fill="#bae6fd" opacity=".7"/><circle cx="530" cy="300" r="34" fill="#a16207"/>'), temperature_entity_id: 'sensor.wohnzimmer_temperatur', humidity_entity_id: 'sensor.wohnzimmer_luftfeuchte' },
      // Stand-in for an uploaded area picture
      kuche: { area_id: 'kuche', name: 'Küche', icon: 'mdi:countertop', floor_id: 'eg', picture: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="300"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="#b45309"/><stop offset="1" stop-color="#1e3a8a"/></linearGradient></defs><rect width="800" height="300" fill="url(#g)"/><circle cx="620" cy="90" r="60" fill="#fde68a" opacity=".6"/></svg>')}` },
      esszimmer: { area_id: 'esszimmer', name: 'Esszimmer', icon: 'mdi:table-chair', floor_id: 'eg' },
      eingangstur: { area_id: 'eingangstur', name: 'Eingangstür', icon: 'mdi:door', floor_id: 'eg' },
      // A picture set on the area in HA, to see the room header with one
      schlafzimmer: { area_id: 'schlafzimmer', name: 'Schlafzimmer', icon: 'mdi:bed', floor_id: 'og', picture: still('#1e3a8a', '#7c2d12', '<rect x="80" y="220" width="480" height="120" rx="16" fill="#e2e8f0"/><rect x="100" y="180" width="140" height="60" rx="20" fill="#f8fafc"/><rect x="400" y="60" width="180" height="120" fill="#fde68a"/>') },
      bad: { area_id: 'bad', name: 'Bad', icon: 'mdi:bathtub', floor_id: 'og' },
      buro_keller: { area_id: 'buro_keller', name: 'Büro Keller', icon: 'mdi:chair-rolling', floor_id: 'keller' },
      flur: { area_id: 'flur', name: 'Flur', icon: null },
      garage: { area_id: 'garage', name: 'Garage', icon: 'mdi:garage' },
      garten: { area_id: 'garten', name: 'Garten', icon: 'mdi:flower' },
      waschkeller: { area_id: 'waschkeller', name: 'Waschkeller', icon: 'mdi:washing-machine', floor_id: 'keller' },
      kinderzimmer: { area_id: 'kinderzimmer', name: 'Kinderzimmer', icon: 'mdi:teddy-bear', floor_id: 'og' },
    },
    floors: {
      keller: { floor_id: 'keller', name: 'Keller', level: -1, icon: 'mdi:home-floor-b' },
      eg: { floor_id: 'eg', name: 'Erdgeschoss', level: 0, icon: 'mdi:home-floor-0' },
      og: { floor_id: 'og', name: 'Obergeschoss', level: 1, icon: 'mdi:home-floor-1' },
    },
    themes: { darkMode: dark },
    language: 'de',
    locale: { language: 'de' },
    user: { id: 'u-frank', name: 'Frank Carlo', is_admin: true },
    // The Music Assistant add-on's sidebar panel, through which the music page reads the whole queue
    panels: { d5369777_music_assistant: { url_path: 'd5369777_music_assistant', config: { addon: 'd5369777_music_assistant' } } },
    formatEntityState: (e: HassEntity) => {
      const map: Record<string, string> = {
        home: 'Zuhause', not_home: 'Unterwegs', active: 'Aktiv', on: 'An', off: 'Aus', open: 'Offen', closed: 'Geschlossen', locked: 'Verriegelt', unlocked: 'Entriegelt', jammed: 'Blockiert',
        docked: 'Angedockt', cleaning: 'Saugt', returning: 'Kehrt zurück', idle: 'Untätig', error: 'Fehler',
        playing: 'Spielt', paused: 'Pausiert', heat: 'Heizen', armed_home: 'Scharf (zu Hause)', disarmed: 'Unscharf', triggered: 'Ausgelöst', partlycloudy: 'Teilweise bewölkt', unavailable: 'Nicht verfügbar',
      }
      const unit = e.attributes.unit_of_measurement
      return map[e.state] ?? (unit ? `${e.state} ${unit}` : e.state)
    },
    callService: async () => undefined,
    // Daily forecast like met.no: a mild day today, rain on day three
    connection: {
      subscribeMessage: async <T,>(callback: (msg: T) => void, msg: Record<string, unknown>) => {
        if (msg.type === 'calendar/event/subscribe') return calendarSubscribe(callback as (m: unknown) => void, msg)
        if (msg.type === 'preset_schedule/subscribe') {
          if (!options.presetSchedule) throw new Error('mock: preset_schedule is not loaded')
          setTimeout(() => callback(psState() as T), 0)
          return () => undefined
        }
        if (msg.type !== 'weather/subscribe_forecast') throw new Error(`mock: ${msg.type}`)
        const day = (n: number) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d.toISOString() }
        const forecast = [
          { datetime: day(0), condition: 'partlycloudy', temperature: 13, templow: 6, precipitation_probability: 10 },
          { datetime: day(1), condition: 'sunny', temperature: 15, templow: 4 },
          { datetime: day(2), condition: 'rainy', temperature: 9, templow: 5, precipitation_probability: 80 },
          { datetime: day(3), condition: 'cloudy', temperature: 8, templow: 1 },
          { datetime: day(4), condition: 'snowy-rainy', temperature: 3, templow: -2, precipitation_probability: 60 },
        ]
        // By the hour: a mild afternoon, rain in the evening, a cold clear night
        if (msg.forecast_type === 'hourly') {
          const start = new Date(); start.setMinutes(0, 0, 0)
          const hourly = Array.from({ length: 36 }, (_, i) => {
            const time = new Date(start.getTime() + i * 3_600_000)
            const h = time.getHours()
            const temperature = Math.round((7 + 5 * Math.sin(((h - 9) / 24) * 2 * Math.PI) - i * 0.08) * 10) / 10
            const rain = h >= 17 && h <= 21 && i < 24 ? [40, 75, 90, 60, 25][h - 17]! : 0
            return { datetime: time.toISOString(), condition: rain >= 50 ? 'rainy' : h < 7 || h > 18 ? 'clear-night' : 'partlycloudy', temperature, precipitation_probability: rain, precipitation: rain >= 50 ? 0.8 : 0 }
          })
          setTimeout(() => callback({ type: 'hourly', forecast: hourly } as T), 0)
          return () => undefined
        }
        setTimeout(() => callback({ type: 'daily', forecast } as T), 0)
        return () => undefined
      },
    },
    // Events around today, like HA's calendar API returns them
    callApi: async <T,>(_method: string, path: string) => {
      // What each scene sets: warm light for the cinema, cool for the kitchen, candle light for dinner
      const scene = /^config\/scene\/config\/(.+)$/.exec(path)?.[1]
      if (scene) return ({
        kino: { entities: { 'light.wohnzimmer_decke': { state: 'on', color_temp_kelvin: 2200, brightness: 60 }, 'light.wohnzimmer_stehlampe': { state: 'on', rgb_color: [255, 120, 40] } } },
        hell: { entities: { 'light.kuche': { state: 'on', color_temp_kelvin: 5000 }, 'light.kuche_theke': { state: 'on', color_temp_kelvin: 5000 } } },
        abendessen: { entities: { 'light.esszimmer': { state: 'on', rgb_color: [255, 170, 80] } } },
      } as Record<string, unknown>)[scene] as T
      const [, id, query] = /^calendars\/([^?]+)\?(.*)$/.exec(path) ?? []
      const params = new URLSearchParams(query)
      const from = new Date(params.get('start') ?? 0)
      const to = new Date(params.get('end') ?? 0)
      return (calendarStore()[id ?? ''] ?? [])
        .filter(e => new Date(e.start.dateTime ?? `${e.start.date}T00:00`) < to && new Date(e.end.dateTime ?? `${e.end.date}T00:00`) > from) as T
    },
    callWS: async <T,>(msg: Record<string, unknown>) => {
      if (String(msg.type).startsWith('calendar/event/')) return calendarCommand(msg) as T
      if (msg.type === 'call_service' && msg.domain === 'timer_list' && msg.service === 'get_timers') {
        const id = String((msg.target as { entity_id?: string } | undefined)?.entity_id)
        return { context: {}, response: { [id]: { timers: id === 'timer_list.kuche_wandtablet_timer' ? voiceTimerStore.map(t => ({ ...t })) : [] } } } as T
      }
      if (msg.type === 'call_service' && msg.domain === 'music_assistant') return { context: {}, response: musicResponse(msg, latest ?? states) } as T
      if (msg.type === 'media_player/browse_media' && msg.entity_id === 'media_player.wohnzimmer_sonos_raw') {
        await new Promise(r => setTimeout(r, 300))
        if (!msg.media_content_id) return { title: 'Sonos', children: SPOTIFY_ACCOUNTS.map(a => ({ title: a.title, media_class: 'app', media_content_type: 'spotify://library', media_content_id: a.id, can_expand: true, can_play: false })) } as T
        const node = spotifyBrowse(String(msg.media_content_id))
        if (!node) throw new Error('not found')
        return node as T
      }
      if (msg.type === 'media_player/browse_media') {
        const item = Object.values(library).flat().find(i => i.uri === msg.media_content_id)
        await new Promise(r => setTimeout(r, 300))
        if (!item) throw new Error('not found')
        const children = item.media_type === 'artist' ? library.album.slice(0, 3) : tracksOf(item)
        return { title: item.name, thumbnail: item.image, children: children.map(c => ({
          title: c.media_type === 'track' ? `${c.artists?.[0]?.name} - ${c.name}` : c.name, media_class: c.media_type, media_content_id: c.uri,
          media_content_type: 'music', thumbnail: c.image, can_play: true, can_expand: c.media_type !== 'track',
        })) } as T
      }
      // HA's media, with an Immich account like the integration shows it; pictures are drawn gradients
      if (msg.type === 'media_source/browse_media') {
        await new Promise(r => setTimeout(r, 200))
        const node = mediaBrowse(msg.media_content_id as string | undefined)
        if (!node) throw new Error('not found')
        return node as T
      }
      if (msg.type === 'media_source/resolve_media') return { url: mediaPicture(String(msg.media_content_id)), mime_type: 'image/svg+xml' } as T
      if (msg.type === 'auth/sign_path') return { path: mediaPicture(String(msg.path)) } as T
      // A user's own settings, kept in the browser here; HA keeps them per user on the server
      if (msg.type === 'frontend/get_user_data') {
        try { return { value: JSON.parse(localStorage.getItem(`mock:${msg.key}`) ?? 'null') } as T } catch { return { value: null } as T }
      }
      if (msg.type === 'frontend/set_user_data') {
        try { msg.value == null ? localStorage.removeItem(`mock:${msg.key}`) : localStorage.setItem(`mock:${msg.key}`, JSON.stringify(msg.value)) } catch { /* tests: no storage */ }
        return null as T
      }
      if (msg.type === 'recorder/statistics_during_period') return statistics(msg, latest ?? states) as T
      // What a counter used today: a made-up amount, steady per counter
      if (msg.type === 'recorder/statistic_during_period') {
        const id = String(msg.statistic_id)
        const kwh = 0.4 + (([...id].reduce((h, c) => h + c.charCodeAt(0), 0) % 30) / 10)
        return { change: states[id]?.attributes.unit_of_measurement === 'Wh' ? kwh * 1000 : kwh } as T
      }
      if (msg.type === 'history/history_during_period') return cameraHistory(Date.parse(String(msg.start_time)), msg.entity_ids as string[]) as T
      if (msg.type === 'energy/get_prefs') return {
        energy_sources: [
          { type: 'grid', stat_rate: 'sensor.netz_leistung' },
          { type: 'solar', stat_rate: 'sensor.pv_leistung' },
          { type: 'gas', stat_energy_from: 'sensor.gaszahler_verbrauch', stat_rate: 'sensor.gaszahler_durchfluss', number_energy_price: 0.9 },
          { type: 'water', stat_energy_from: 'sensor.wasserzahler_verbrauch', stat_rate: 'sensor.wasserzahler_durchfluss', number_energy_price: null },
        ],
      } as T
      if (msg.type === 'schedule/list') return structuredClone(scheduleItems) as T
      if (msg.type === 'schedule/update') {
        await new Promise(r => setTimeout(r, 300))
        const { type: _type, schedule_id, ...fields } = msg
        const index = scheduleItems.findIndex(i => i.id === schedule_id)
        if (index < 0) throw new Error('Schedule not found')
        scheduleItems[index] = { id: String(schedule_id), ...fields } as MockSchedule
        const e = scheduleEntity(scheduleItems[index]!)
        if (latest) latest[e.entity_id] = e
        return structuredClone(scheduleItems[index]) as T
      }
      if (msg.type === 'config/label_registry/list') return [
        { label_id: 'ad_hide', name: 'ad_hide' },
        { label_id: 'technik', name: 'Technik' },
        { label_id: 'gast', name: 'Gast' },
      ] as T
      const system = systemResponse(msg)
      if (system !== undefined) return system as T
      if (msg.type !== 'config/auth/list') throw new Error(`mock: ${msg.type}`)
      return [
        { id: 'u-frank', name: 'Frank Carlo', system_generated: false, is_active: true, group_ids: ['system-admin'] },
        { id: 'u-leni', name: 'Leni', system_generated: false, is_active: true, group_ids: ['system-users'] },
        { id: 'u-gast', name: 'Gast', system_generated: false, is_active: true, group_ids: ['system-users'] },
        { id: 'u-sup', name: 'Supervisor', system_generated: true, is_active: true, group_ids: ['system-admin'] },
      ] as T
    },
  }
  return hass
}

/** The newest fake states, for the queue */
let latest: Record<string, HassEntity> | undefined

/** The wall tablet's voice timers: pizza running, one without a name paused, the eggs just rang */
const voiceTimerStore: Record<string, unknown>[] = [
  { timer_id: 'v1', name: 'Pizza', status: 'active', created_duration: 900, finishes_at: new Date(Date.now() + 420_000).toISOString(), paused_remaining: null, ended_at: null, remaining: 420 },
  { timer_id: 'v2', name: null, status: 'paused', created_duration: 600, finishes_at: null, paused_remaining: 312, ended_at: null, remaining: 312 },
  { timer_id: 'v3', name: 'Eier', status: 'finished', created_duration: 420, finishes_at: null, paused_remaining: null, ended_at: new Date(Date.now() - 60_000).toISOString(), remaining: 0 },
]

/** What the timer list's actions do to the store */
function voiceTimerAction(service: string, data: Record<string, any>) {
  const t = voiceTimerStore.find(x => x.timer_id === data.timer_id)
  if (!t) return
  const left = () => t.status === 'active' ? Math.max(0, (Date.parse(String(t.finishes_at)) - Date.now()) / 1000) : Number(t.paused_remaining ?? 0)
  if (service === 'pause_timer') Object.assign(t, { status: 'paused', paused_remaining: left(), finishes_at: null })
  if (service === 'unpause_timer') Object.assign(t, { status: 'active', finishes_at: new Date(Date.now() + left() * 1000).toISOString(), paused_remaining: null })
  if (service === 'add_time') {
    const [h = 0, m = 0, sec = 0] = String(data.duration).split(':').map(Number)
    const add = h * 3600 + m * 60 + sec
    if (t.status === 'active') t.finishes_at = new Date(Date.parse(String(t.finishes_at)) + add * 1000).toISOString()
    else t.paused_remaining = Number(t.paused_remaining ?? 0) + add
  }
  if (service === 'cancel_timer') Object.assign(t, { status: 'cancelled', ended_at: new Date().toISOString() })
  if (service === 'remove_timer') voiceTimerStore.splice(voiceTimerStore.indexOf(t), 1)
}

/** Music Assistant's services that answer: library, search, queue */
async function musicResponse(msg: Record<string, any>, states: Record<string, HassEntity>) {
  await new Promise(r => setTimeout(r, 250))
  const data = msg.service_data ?? {}
  if (msg.service === 'get_library') {
    let items = [...(library[data.media_type] ?? [])]
    if (data.order_by === 'last_played_desc') items = items.slice().reverse()
    if (data.favorite) items = items.slice(0, 5)
    return { items: items.slice(0, data.limit ?? 25), limit: data.limit, offset: 0, media_type: data.media_type }
  }
  if (msg.service === 'search') {
    const q = String(data.name).toLowerCase()
    const hit = (list: Mi[]) => list.filter(i => i.name.toLowerCase().includes(q) || i.artists?.some(a => a.name.toLowerCase().includes(q)))
    return { tracks: hit(library.track), artists: hit(library.artist), albums: hit(library.album), playlists: hit(library.playlist), radio: hit(library.radio) }
  }
  if (msg.service === 'get_queue') {
    const id = [msg.target?.entity_id].flat()[0] as string
    if (id === 'media_player.ma_kuche') {
      const at = (i: number) => fakeQueue.items[i] ? { queue_item_id: fakeQueue.items[i]!.queue_item_id, name: fakeQueue.items[i]!.name, duration: fakeQueue.items[i]!.duration, media_item: fakeQueue.items[i]!.media_item } : null
      const from = data.offset ?? 0
      const listed = data.limit ? { queue_items: fakeQueue.items.slice(from, from + data.limit).map((_, i) => at(from + i)) } : {}
      return { [id]: { ...listed, queue_id: fakeQueue.id, items: fakeQueue.items.length, current_index: fakeQueue.current, current_item: at(fakeQueue.current), next_item: at(fakeQueue.current + 1) } }
    }
    const e = states[id]
    const current = library.track.find(t => t.uri === e?.attributes.media_content_id) ?? library.track[0]!
    const next = library.track[(library.track.indexOf(current) + 1) % library.track.length]!
    return { [id]: { queue_id: id.replace('media_player.', ''), items: 24, current_item: { name: current.name, media_item: current }, next_item: { name: next.name, media_item: next } } }
  }
  return {}
}

/** Music Assistant's queue actions by HA version: listing came with 2026.12, single tracks with 2027.1 */
export function queueServices(version: '2026.11' | '2026.12' | '2027.1'): HomeAssistant['services'] {
  return {
    music_assistant: {
      get_queue: { fields: version === '2026.11' ? {} : { limit: {}, offset: {}, username: {} } },
      ...(version === '2027.1' ? {
        play_queue_item: { fields: { queue_item_id: {} } },
        move_queue_item: { fields: { queue_item_id: {}, shift: {}, play_next: {} } },
        remove_queue_item: { fields: { queue_item_id: {} } },
      } : {}),
    },
  }
}

/** Applies a service call to the fake states, so the harness reacts like HA would. */
/** Scenes made by scene.create: what each kept, put back when it is turned on */
const snapshots = new Map<string, Record<string, HassEntity>>()

export function applyService(hass: HomeAssistant, called: string, service: string, data: Record<string, any> = {}, target: Record<string, any> = {}): HomeAssistant {
  // scene.create with snapshot_entities keeps their states; turning that scene on puts them back
  if (called === 'scene' && service === 'create') {
    const id = `scene.${data.scene_id}`
    snapshots.set(id, Object.fromEntries((data.snapshot_entities ?? []).map((e: string) => [e, hass.states[e]]).filter(([, st]: [string, unknown]) => st)))
    return { ...hass, states: { ...hass.states, [id]: { entity_id: id, state: 'unknown', attributes: { friendly_name: data.scene_id, entity_id: data.snapshot_entities } } } }
  }
  const restore = called === 'scene' && service === 'turn_on' ? [].concat(target.entity_id ?? []).map((id: string) => snapshots.get(id)).filter(Boolean) : []
  if (restore.length) return { ...hass, states: { ...hass.states, ...Object.assign({}, ...restore) } }
  const ids: string[] = [].concat(target.entity_id ?? [])
  const states = { ...hass.states }
  for (const id of ids) {
    const e = states[id]
    if (!e) continue
    // homeassistant.turn_on/off acts on each entity's own domain
    const domain = called === 'homeassistant' ? id.split('.')[0]! : called
    let { state } = e
    const attributes = { ...e.attributes }
    if (service === 'toggle') state = state === 'on' ? 'off' : 'on'
    if (service === 'turn_on') state = domain === 'scene' ? new Date().toISOString() : 'on'
    if (service === 'press') state = new Date().toISOString()
    if (service === 'turn_off') state = 'off'
    if (domain === 'alarm_control_panel' && service.startsWith('alarm_arm_')) state = service.replace('alarm_arm_', 'armed_')
    if (domain === 'alarm_control_panel' && service === 'alarm_disarm') state = 'disarmed'
    if (domain === 'automation' && service === 'trigger') attributes.last_triggered = new Date().toISOString()
    if (domain === 'input_datetime') state = [data.date, data.time].filter(Boolean).join(' ')
    if (domain === 'counter') {
      if (service === 'reset') state = String(attributes.initial ?? 0)
      if (service === 'increment' || service === 'decrement') state = String(Number(state) + (service === 'increment' ? 1 : -1) * (attributes.step ?? 1))
    }
    if (domain === 'media_player' && service === 'select_source') attributes.source = data.source
    if (domain === 'update' && service === 'install') { attributes.in_progress = true; attributes.update_percentage = 42 }
    if (domain === 'update' && service === 'skip') state = 'off'
    if (service === 'select_option') state = String(data.option)
    if (service === 'set_value') state = String(data.value)
    if (domain === 'vacuum') state = ({ start: 'cleaning', pause: 'paused', stop: 'idle', return_to_base: 'returning' } as Record<string, string>)[service] ?? state
    if (domain === 'vacuum' && data.fan_speed) attributes.fan_speed = data.fan_speed
    // A timer runs from its duration, or from what was left when it was paused
    if (domain === 'timer') {
      const hms = (v: unknown) => String(v ?? '0:00:00').split(':').reduce((sum, n) => sum * 60 + Number(n), 0) * 1000
      const left = e.state === 'active' ? Date.parse(String(attributes.finishes_at)) - Date.now() : hms(e.state === 'paused' ? attributes.remaining : attributes.duration)
      const clock = (ms: number) => { const t = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(t / 3600)}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}` }
      if (service === 'start') { state = 'active'; attributes.finishes_at = new Date(Date.now() + left).toISOString() }
      if (service === 'pause') { state = 'paused'; attributes.remaining = clock(left); delete attributes.finishes_at }
      if (service === 'cancel') { state = 'idle'; delete attributes.finishes_at; attributes.remaining = attributes.duration }
    }
    // A timer list's actions name the timer; the list's state is how many run
    if (domain === 'timer_list') {
      voiceTimerAction(service, data)
      state = String(voiceTimerStore.filter(t => t.status === 'active').length)
    }
    if (domain === 'light' && data.brightness_pct) { state = 'on'; attributes.brightness = Math.round(data.brightness_pct * 2.55) }
    if (domain === 'light' && service === 'turn_on' && !attributes.brightness) attributes.brightness = 255
    if (domain === 'light' && data.color_temp_kelvin) { state = 'on'; attributes.color_mode = 'color_temp'; attributes.color_temp_kelvin = data.color_temp_kelvin }
    if (domain === 'light' && data.hs_color) { state = 'on'; attributes.color_mode = 'hs'; attributes.hs_color = data.hs_color; attributes.rgb_color = hsRgb(data.hs_color) }
    if (domain === 'climate' && data.temperature !== undefined) attributes.temperature = data.temperature
    // A preset brings its own target; setting a target by hand leaves the preset
    if (domain === 'climate' && service === 'set_hvac_mode') { state = String(data.hvac_mode); attributes.hvac_action = state === 'off' ? 'off' : 'idle' }
    if (domain === 'climate' && service === 'set_preset_mode') {
      attributes.preset_mode = data.preset_mode
      const temp = attributes.preset_temperatures?.[`${data.preset_mode}_temp`]
      if (temp !== undefined) attributes.temperature = temp
    }
    if (domain === 'climate' && service === 'set_temperature' && attributes.preset_modes) attributes.preset_mode = 'none'
    if (domain === 'fan') {
      Object.assign(attributes, data)
      if (service === 'set_percentage') state = data.percentage ? 'on' : 'off'
    }
    if (domain === 'cover') {
      if (service === 'set_cover_position') { attributes.current_position = data.position; state = data.position ? 'open' : 'closed' }
      if (service === 'set_cover_tilt_position') attributes.current_tilt_position = data.tilt_position
      if (service === 'open_cover') { state = 'open'; attributes.current_position = 100 }
      if (service === 'close_cover') { state = 'closed'; attributes.current_position = 0 }
    }
    // lock.open unlatches the door, like a Nuki pulling the latch
    if (domain === 'lock') state = service === 'lock' ? 'locked' : service === 'open' ? 'open' : 'unlocked'
    if (domain === 'media_player' && service === 'media_play_pause') state = state === 'playing' ? 'paused' : 'playing'
    if (domain === 'media_player' && service === 'media_play') state = 'playing'
    if (domain === 'media_player' && service === 'media_pause') state = 'paused'
    if (domain === 'media_player' && service === 'volume_set') attributes.volume_level = data.volume_level
    if (domain === 'media_player' && service === 'volume_mute') attributes.is_volume_muted = data.is_volume_muted
    if (domain === 'media_player' && service === 'shuffle_set') attributes.shuffle = data.shuffle
    if (domain === 'media_player' && service === 'repeat_set') attributes.repeat = data.repeat
    if (domain === 'media_player' && service === 'media_seek') Object.assign(attributes, { media_position: data.seek_position, media_position_updated_at: new Date().toISOString() })
    if (domain === 'media_player' && service === 'join') attributes.group_members = [id, ...((attributes.group_members ?? []) as string[]).filter((m: string) => m !== id), ...data.group_members]
    if (domain === 'media_player' && service === 'unjoin') {
      for (const [other, o] of Object.entries(states)) {
        if (other !== id && (o.attributes.group_members as string[] | undefined)?.includes(id)) {
          states[other] = { ...o, attributes: { ...o.attributes, group_members: (o.attributes.group_members as string[]).filter(m => m !== id) } }
        }
      }
    }
    if (id === 'media_player.ma_kuche' && ['media_next_track', 'media_previous_track'].includes(service)) {
      const to = fakeQueue.current + (service === 'media_next_track' ? 1 : -1)
      if (fakeQueue.items[to]) {
        fakeQueue.current = to
        Object.assign(attributes, queueAttributes(fakeQueue.items[to]!))
      }
    } else if (domain === 'media_player' && ['media_next_track', 'media_previous_track'].includes(service)) {
      const list = library.track
      const at = list.findIndex(t => t.uri === attributes.media_content_id)
      const next = list[(at + (service === 'media_next_track' ? 1 : list.length - 1)) % list.length]!
      Object.assign(attributes, { media_title: next.name, media_artist: next.artists?.[0]?.name, media_content_id: next.uri, entity_picture_local: next.image, media_position: 0, media_position_updated_at: new Date().toISOString(), media_duration: 240 })
    }
    if (called === 'music_assistant' && service === 'play_media') {
      const all = Object.values(library).flat()
      const item = all.find(i => i.uri === data.media_id)
      const start = all.find(i => i.uri === data.start_item) ?? (item?.media_type === 'track' || item?.media_type === 'radio' ? item : library.track[0])
      if (id === 'media_player.ma_kuche' && item) {
        const list = item.media_type === 'track' || item.media_type === 'radio' ? [item] : tracksOf(item)
        if (data.radio_mode && item.media_type === 'track') radioFrom(item)
        else if (data.enqueue === 'next') fakeQueue.items.splice(fakeQueue.current + 1, 0, ...list.map(queueItem))
        else if (data.enqueue === 'add') fakeQueue.items.push(...list.map(queueItem))
        else setQueue(list, Math.max(0, list.findIndex(t => t.uri === start?.uri)))
      }
      if (['play', 'replace', undefined].includes(data.enqueue) && start) {
        state = 'playing'
        Object.assign(attributes, {
          media_title: start.name, media_artist: start.artists?.[0]?.name, media_content_id: start.uri, entity_picture_local: start.image,
          media_position: 0, media_position_updated_at: new Date().toISOString(), media_duration: start.media_type === 'radio' ? 0 : 240,
        })
      }
    }
    if (id === 'media_player.ma_kuche' && service === 'clear_playlist') {
      setQueue([])
      state = 'idle'
    }
    const queued = id === 'media_player.ma_kuche' && data.queue_item_id ? fakeQueue.items.findIndex(i => i.queue_item_id === data.queue_item_id) : -1
    if (called === 'music_assistant' && queued >= 0) {
      if (service === 'play_queue_item') {
        fakeQueue.current = queued
        state = 'playing'
        Object.assign(attributes, queueAttributes(fakeQueue.items[queued]!))
      }
      if (service === 'remove_queue_item' || service === 'move_queue_item') {
        const [item] = fakeQueue.items.splice(queued, 1)
        if (queued < fakeQueue.current) fakeQueue.current--
        if (service === 'move_queue_item') fakeQueue.items.splice(fakeQueue.current + 1, 0, item!)
      }
    }
    if (called === 'music_assistant' && service === 'transfer_queue') {
      const from = states[data.source_player]
      if (from) {
        for (const key of ['media_title', 'media_artist', 'media_content_id', 'entity_picture_local', 'media_duration', 'media_position', 'media_position_updated_at']) attributes[key] = from.attributes[key]
        state = 'playing'
        states[data.source_player] = { ...from, state: 'idle' }
      }
    }
    states[id] = { ...e, state, attributes }
  }
  latest = states
  return { ...hass, states }
}

interface MockEvent { summary: string; start: { date?: string; dateTime?: string }; end: { date?: string; dateTime?: string }; uid: string; recurrence_id?: string; rrule?: string; location?: string; description?: string }
let calendars: Record<string, MockEvent[]> | undefined

/** The harness calendars, kept while the page lives so adding, changing and deleting show up */
function calendarStore() {
  if (calendars) return calendars
  const day = (offset: number, h = 0, m = 0) => { const d = new Date(); d.setHours(h, m, 0, 0); d.setDate(d.getDate() + offset); return d }
  const local = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  let n = 0
  const timed = (summary: string, offset: number, h: number, m: number, minutes: number, extra = {}): MockEvent =>
    ({ summary, uid: `mock-${++n}`, start: { dateTime: day(offset, h, m).toISOString() }, end: { dateTime: new Date(day(offset, h, m).getTime() + minutes * 60_000).toISOString() }, ...extra })
  const allDay = (summary: string, offset: number, days = 1): MockEvent => ({ summary, uid: `mock-${++n}`, start: { date: local(day(offset)) }, end: { date: local(day(offset + days)) } })
  // A weekly series: each week's event is one occurrence with its own recurrence_id
  const weekly = Array.from({ length: 8 }, (_, w) => timed('Fußball Training', w * 7 - 7, 17, 30, 90, { uid: 'mock-training', rrule: 'FREQ=WEEKLY', recurrence_id: local(day(w * 7 - 7)).replaceAll('-', '') }))
  calendars = {
    'calendar.familie': [
      allDay('Geburtstag Margit', 0),
      timed('Zahnarzt Leni', 0, 9, 30, 60, { location: 'Praxis Dr. Berg, Schloßstraße 4' }),
      timed('Elternabend', 0, 19, 0, 90),
      timed('Einkaufen', 1, 10, 0, 60),
      timed('Geburtstag Oma', 2, 15, 0, 180, { description: 'Kuchen mitbringen' }),
      timed('Frühstück mit Tom', 2, 9, 0, 90),
      timed('Physiotherapie', 3, 8, 0, 45),
      timed('Kino', 5, 20, 15, 150),
      allDay('Urlaub Sylt', 12, 5),
      timed('Kita Fest', -3, 14, 0, 120),
      ...weekly,
    ],
    'calendar.abfall': [allDay('Restmüll', 1), allDay('Papier', 8), allDay('Gelbe Tonne', 4), allDay('Bio', 11), allDay('Restmüll', 15)],
    'calendar.feiertage': [allDay('Martinstag', 5)],
    'calendar.dhl_zustellungen': [timed('Paket von Thalia', 0, 10, 0, 240)],
    'calendar.frank_arbeit': [timed('Team-Meeting', 0, 9, 0, 60), timed('Kundentermin', 0, 14, 0, 90, { location: 'Duisburg' }), timed('Leni abholen', 0, 13, 15, 30), timed('Zahnarzt', 1, 8, 30, 45)],
    'calendar.leni_stundenplan': untisEvents('leni'),
    'calendar.tom_stundenplan': untisEvents('tom'),
    'calendar.stundenplan_mia': handTimetable(),
  }
  return calendars
}

/** A timetable typed in by hand, without WebUntis: the main lesson every morning, then a few subjects, weekdays */
function handTimetable(): MockEvent[] {
  const days: [string, string, string][][] = [
    [['09:55', '10:40', 'Englisch'], ['10:45', '11:30', 'Musik'], ['11:45', '12:30', 'Übstunde']],
    [['09:55', '10:40', 'Religion'], ['10:45', '11:30', 'Englisch']],
    [['10:45', '11:30', 'Übstunde'], ['11:45', '12:30', 'Spielturnen']],
    [['10:45', '11:30', 'Eurythmie']],
    [['09:55', '10:40', 'Englisch'], ['10:45', '11:30', 'Musik'], ['11:45', '13:20', 'Handarbeit']],
  ]
  const out: MockEvent[] = []
  for (let offset = -7; offset <= 14; offset++) {
    const d = new Date(); d.setDate(d.getDate() + offset)
    const lessons = days[d.getDay() - 1]
    if (!lessons) continue
    const at = (hm: string) => { const t = new Date(d); const [h, m] = hm.split(':').map(Number); t.setHours(h!, m!, 0, 0); return t.toISOString() }
    for (const [from, to, summary] of [['07:50', '09:40', 'Hauptunterricht'] as [string, string, string], ...lessons]) {
      out.push({ uid: `mia-${offset}-${from}`, summary, start: { dateTime: at(from) }, end: { dateTime: at(to) }, location: summary === 'Spielturnen' ? 'Turnhalle' : '3. Klasse' })
    }
  }
  return out
}

/** A calendar entity's own state: on during an event, with the current or next one's times */
function calendarState(id: string, name: string) {
  const now = Date.now()
  const events = (calendarStore()[id] ?? []).filter(e => e.end.dateTime && Date.parse(e.end.dateTime) > now).sort((a, b) => Date.parse(a.start.dateTime!) - Date.parse(b.start.dateTime!))
  const e = events[0]
  const local = (iso?: string) => { if (!iso) return undefined; const d = new Date(iso); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:00` }
  return {
    entity_id: id, state: e && Date.parse(e.start.dateTime!) <= now ? 'on' : 'off',
    attributes: { friendly_name: name, ...(e ? { message: e.summary, all_day: false, start_time: local(e.start.dateTime), end_time: local(e.end.dateTime), location: e.location ?? '' } : {}) },
  }
}

/** HA's calendar/event/create, update and delete, on the harness calendars */
// Calendar subscriptions like HA 2026.5: the range's events right away, again after every change,
// in the subscription's format (plain date or date-time strings)
const calendarListeners = new Set<{ id: string; from: Date; to: Date; push: (m: unknown) => void }>()
function calendarPush(l: { id: string; from: Date; to: Date; push: (m: unknown) => void }) {
  const at = (v: { date?: string; dateTime?: string }) => v.dateTime ?? v.date!
  const events = (calendarStore()[l.id] ?? [])
    .filter(e => new Date(e.start.dateTime ?? `${e.start.date}T00:00`) < l.to && new Date(e.end.dateTime ?? `${e.end.date}T00:00`) > l.from)
    .map(e => ({ ...e, start: at(e.start), end: at(e.end), all_day: !e.start.dateTime }))
  setTimeout(() => l.push({ events }), 0)
}
function calendarSubscribe(push: (m: unknown) => void, msg: Record<string, unknown>) {
  const l = { id: msg.entity_id as string, from: new Date(msg.start as string), to: new Date(msg.end as string), push }
  calendarListeners.add(l)
  calendarPush(l)
  return () => { calendarListeners.delete(l) }
}
/** As if someone added an event on their phone, an hour long: addCalendarEvent('calendar.frank_arbeit', 'Dentist', 1, 12) */
if (typeof window !== 'undefined') (window as unknown as { addCalendarEvent: (id: string, summary: string, days?: number, hour?: number) => void }).addCalendarEvent = (id, summary, days = 0, hour = 16) => {
  const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0)
  const end = new Date(d.getTime() + 3_600_000)
  ;(calendarStore()[id] ??= []).push({ uid: `phone-${Date.now()}`, summary, start: { dateTime: d.toISOString() }, end: { dateTime: end.toISOString() } })
  calendarListeners.forEach(l => l.id === id && calendarPush(l))
}

function calendarCommand(msg: Record<string, unknown>) {
  const list = calendarStore()[msg.entity_id as string] ?? []
  const when = (v: string) => (v.includes('T') ? { dateTime: new Date(v).toISOString() } : { date: v })
  const fields = (e: Record<string, string>) => ({ summary: e.summary!, start: when(e.dtstart!), end: when(e.dtend!), ...(e.location ? { location: e.location } : {}), ...(e.description ? { description: e.description } : {}) })
  const hits = (e: MockEvent) => e.uid === msg.uid && (!msg.recurrence_id || (msg.recurrence_range ? e.recurrence_id! >= (msg.recurrence_id as string) : e.recurrence_id === msg.recurrence_id))
  if (msg.type === 'calendar/event/create') list.push({ uid: `mock-${Date.now()}`, ...fields(msg.event as Record<string, string>) })
  if (msg.type === 'calendar/event/delete') for (let i = list.length - 1; i >= 0; i--) if (hits(list[i]!)) list.splice(i, 1)
  if (msg.type === 'calendar/event/update') {
    const target = list.find(hits)
    if (!target) throw new Error('Termin nicht gefunden')
    Object.assign(target, { location: undefined, description: undefined }, fields(msg.event as Record<string, string>))
  }
  calendarListeners.forEach(l => l.id === msg.entity_id && calendarPush(l))
  return null
}

// What HA tells admins about itself, shaped like the real websocket answers (HA OS with Supervisor)
let backupState = 'idle'
let lastBackup = new Date(Date.now() - 5 * 3_600_000).toISOString()
function systemResponse(msg: Record<string, unknown>): unknown {
  const ago = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()
  if (msg.type === 'supervisor/api' && msg.endpoint === '/core/stats') return { cpu_percent: 12.4, memory_percent: 23.6, memory_usage: 1_935_462_400, memory_limit: 8_218_099_712 }
  if (msg.type === 'supervisor/api' && msg.endpoint === '/host/info') return { disk_total: 1877.1, disk_used: 54.2, disk_free: 1746.6 }
  if (msg.type === 'repairs/list_issues') return { issues: [
    { domain: 'homeassistant', issue_id: 'deprecated_yaml_ping', translation_key: 'deprecated_yaml', translation_placeholders: { integration_title: 'Ping' }, severity: 'warning', ignored: false, is_fixable: false, created: ago(30) },
    { domain: 'zha', issue_id: 'inconsistent_network_settings', translation_key: 'inconsistent_network_settings', translation_placeholders: null, severity: 'error', ignored: false, is_fixable: true, created: ago(2) },
    { domain: 'spook', issue_id: 'unused_blueprint', translation_key: 'unused_blueprints', translation_placeholders: { blueprint: 'Cast to Hub' }, severity: 'warning', ignored: true, created: ago(300) },
  ] }
  if (msg.type === 'frontend/get_translations') return { resources: {
    'component.homeassistant.issues.deprecated_yaml.title': 'The {integration_title} YAML configuration is being removed',
  } }
  if (msg.type === 'config_entries/get') return [
    { entry_id: 'e1', domain: 'hue', title: 'Hue Bridge', state: 'loaded', source: 'zeroconf', disabled_by: null, reason: null },
    { entry_id: 'e2', domain: 'wiz', title: 'WiZ Stehlampe', state: 'setup_retry', source: 'user', disabled_by: null, reason: 'Failed to connect to the WiZ device at 192.168.178.142' },
    { entry_id: 'e3', domain: 'tuya_local', title: 'LED-Streifen', state: 'setup_error', source: 'user', disabled_by: null, reason: null },
    { entry_id: 'e4', domain: 'fritz', title: 'Repeater Dach', state: 'not_loaded', source: 'ignore', disabled_by: null, reason: null },
    { entry_id: 'e5', domain: 'shelly', title: 'Alte Steckdose', state: 'not_loaded', source: 'user', disabled_by: 'user', reason: null },
  ]
  if (msg.type === 'config_entries/flow/progress') return [
    { flow_id: 'f9', handler: 'spotify', context: { source: 'reauth', title_placeholders: { name: 'Spotify Frank' } } },
  ]
  if (msg.type === 'system_log/list') return [
    { name: 'homeassistant.components.sonos.speaker', message: ['Subscription renewal failed for Küche'], level: 'ERROR', timestamp: Date.now() / 1000 - 600, count: 14 },
    { name: 'custom_components.device_pulse.coordinator', message: ['[Shelly] ping failed'], level: 'WARNING', timestamp: Date.now() / 1000 - 60, count: 236 },
    { name: 'homeassistant.components.automation.flur_licht', message: ['Error while executing automation automation.flur_licht: entity light.flur_alt not found'], level: 'ERROR', timestamp: Date.now() / 1000 - 4000, count: 1 },
  ]
  if (msg.type === 'backup/info') return {
    backups: [
      { backup_id: 'b2', name: 'Automatic backup 2026.11.0', date: lastBackup, agents: { 'google_drive.frank': { size: 8_808_304_640 } } },
      { backup_id: 'b1', name: 'Automatic backup 2026.10.2', date: ago(29), agents: { 'hassio.local': { size: 8_500_000_000 } } },
    ],
    last_attempted_automatic_backup: lastBackup,
    last_completed_automatic_backup: lastBackup,
    next_automatic_backup: new Date(Date.now() + 19 * 3_600_000).toISOString(),
    state: backupState,
  }
  if (msg.type === 'backup/generate_with_automatic_settings') {
    backupState = 'create_backup'
    setTimeout(() => { backupState = 'idle'; lastBackup = new Date().toISOString() }, 8000)
    return { backup_job_id: 'job1' }
  }
  return undefined
}

/** Hourly means of the last day: a slow wave around the current value, a little noise on top. Meters: their change per hour or month */
function statistics(msg: Record<string, unknown>, states: Record<string, { state: string }>) {
  const start = Date.parse(String(msg.start_time))
  if ((msg.types as string[]).includes('change')) {
    const out: Record<string, { start: number; end: number; change: number }[]> = {}
    for (const id of msg.statistic_ids as string[]) {
      const water = id.includes('wasser')
      if (msg.period === 'month') { out[id] = [{ start, end: Date.now(), change: water ? 3.84 : 41.2 }]; continue }
      if (msg.period === 'day') {
        // A day per entry from the start on: more gas on cold days, water steady with a wash day now and then
        const count = Math.max(1, Math.ceil((Date.now() - start) / 86400_000))
        out[id] = Array.from({ length: count }, (_, i) => {
          const at = new Date(start)
          at.setDate(at.getDate() + i)
          const change = water ? 0.18 + (i % 4 === 1 ? 0.12 : 0) + (i % 3) * 0.02 : 3.2 + 1.6 * Math.sin(i / 2.3) + (i % 5) * 0.3
          return { start: at.getTime(), end: at.getTime() + 86400_000, change }
        })
        continue
      }
      const hours = Math.max(1, Math.ceil(((msg.end_time ? Date.parse(String(msg.end_time)) : Date.now()) - start) / 3600_000))
      out[id] = Array.from({ length: hours }, (_, i) => {
        const at = new Date(start + i * 3600_000)
        const h = at.getHours()
        // Heating mornings and evenings; water at breakfast, lunch and the evening
        const change = water ? ([7, 8, 12, 19, 20].includes(h) ? 0.02 + (h % 3) * 0.015 : h > 6 && h < 23 && i % 4 === 0 ? 0.005 : 0)
          : h >= 6 && h <= 9 ? 0.35 + (h - 6) * 0.05 : h >= 17 && h <= 22 ? 0.25 : h < 5 ? 0.04 : 0.12
        return { start: at.getTime(), end: at.getTime() + 3600_000, change }
      })
    }
    return out
  }
  const out: Record<string, { start: number; end: number; mean: number }[]> = {}
  // A room's day in five-minute means: cooler at night, the heating catching up in the morning, ending at now
  if (msg.period === '5minute') {
    for (const id of msg.statistic_ids as string[]) {
      const now = Number(states[id]?.state)
      if (!Number.isFinite(now)) continue
      const seed = [...id].reduce((n, c) => n + c.charCodeAt(0), 0) % 7
      const count = Math.floor((Date.now() - start) / 300_000)
      const at = (time: number) => {
        const h = new Date(time).getHours() + new Date(time).getMinutes() / 60
        const night = h < 6 ? -1.6 - (h / 6) * 0.6 : h < 8 ? -2.2 + (h - 6) * 1.1 : h > 22 ? -(h - 22) * 0.8 : 0
        return night + 0.35 * Math.sin((h + seed) / 2.1) + (seed - 3) * 0.12
      }
      const shift = now - at(Date.now())
      out[id] = Array.from({ length: count }, (_, i) => {
        const t0 = start + i * 300_000
        return { start: t0, end: t0 + 300_000, mean: Math.round((at(t0) + shift) * 100) / 100 }
      })
    }
    return out
  }
  for (const id of msg.statistic_ids as string[]) {
    const now = Number(states[id]?.state)
    if (!Number.isFinite(now)) continue
    const seed = [...id].reduce((n, c) => n + c.charCodeAt(0), 0)
    const swing = Math.max(0.5, Math.abs(now) * 0.08)
    // Asked for the days before today (what is usual): every hour of them, power a good deal lower than now
    const end = msg.end_time ? Date.parse(String(msg.end_time)) : start + 24 * 3600_000
    const base = msg.end_time && msg.units ? now * 0.6 : now
    out[id] = Array.from({ length: Math.round((end - start) / 3600_000) }, (_, h) => ({
      start: start + h * 3600_000, end: start + (h + 1) * 3600_000,
      mean: base + swing * Math.sin((h + seed) / 3.8) + swing * 0.25 * Math.sin(h * 1.7 + seed),
    }))
  }
  return out
}
