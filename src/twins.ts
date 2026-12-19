// Speaker twins: Music Assistant adds its own player for each speaker it plays on, beside the one of the speaker's
// own integration (Sonos, Cast, …). They are one speaker, so the dashboard shows one: Music Assistant's, which opens
// the dashboard's player and plays the library. When the speaker plays something Music Assistant did not start (the
// Sonos app, a cast from a phone), only its own integration knows what: then Music Assistant's player shows that.
//
// The two are found through their devices: Music Assistant names its device after the speaker's id (Sonos'
// RINCON_…, the Cast UUID, a MAC), which the other integration has among its identifiers or connections.
import type { HassEntity, HomeAssistant } from './types'

const norm = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '')

interface Twins {
  /** The speaker's own player → Music Assistant's */
  toMa: Map<string, string>
  /** Music Assistant's player → the speaker's own */
  toNative: Map<string, string>
}

const EMPTY: Twins = { toMa: new Map(), toNative: new Map() }
const cache = new WeakMap<object, Twins>()

const isPlayer = (id: string) => id.startsWith('media_player.')

/** The pairs of the house, found once per registry */
export function speakerTwins(hass: HomeAssistant): Twins {
  if (!hass.entities || !hass.devices) return EMPTY
  const cached = cache.get(hass.entities)
  if (cached) return cached
  const entries = Object.values(hass.entities).filter(e => isPlayer(e.entity_id) && e.device_id)
  // Music Assistant's players by the speaker ids their devices carry; its dashboard displays ("dashboard:…") are no speakers
  const maByKey = new Map<string, string>()
  const maByDevice = new Map<string, string>()
  for (const entry of entries) {
    if (entry.platform !== 'music_assistant') continue
    const device = hass.devices[entry.device_id!]
    const ids = (device?.identifiers ?? []).filter(([domain, value]) => domain === 'music_assistant' && !value.startsWith('dashboard:'))
    if (!ids.length) continue
    maByDevice.set(entry.device_id!, entry.entity_id)
    for (const [, value] of ids) {
      maByKey.set(norm(value), entry.entity_id)
      // UPnP and AirPlay players: "up" and the MAC
      const mac = /^up([0-9a-f]{12})$/i.exec(value)?.[1]
      if (mac) maByKey.set(norm(mac), entry.entity_id)
    }
  }
  const twins: Twins = { toMa: new Map(), toNative: new Map() }
  if (!maByKey.size) return cache.set(hass.entities, twins), twins
  for (const entry of entries) {
    if (entry.platform === 'music_assistant') continue
    // A TV keeps its own player: the remote and the apps need it
    if (hass.states[entry.entity_id]?.attributes.device_class === 'tv') continue
    const device = hass.devices[entry.device_id!]
    const keys = [
      ...(device?.identifiers ?? []).filter(([domain]) => domain !== 'music_assistant').map(([, value]) => norm(value)),
      ...(device?.connections ?? []).filter(([kind]) => kind === 'mac').map(([, value]) => norm(value)),
    ]
    const ma = maByDevice.get(entry.device_id!) ?? keys.map(k => maByKey.get(k)).find(Boolean)
    if (!ma || twins.toNative.has(ma)) continue
    twins.toMa.set(entry.entity_id, ma)
    twins.toNative.set(ma, entry.entity_id)
  }
  cache.set(hass.entities, twins)
  return twins
}

/** The speaker's own player beside a Music Assistant one, if it has one */
export const nativeTwin = (hass: HomeAssistant, entityId: string) => speakerTwins(hass).toNative.get(entityId)

/** Music Assistant's player for a speaker's own one */
export const maTwin = (hass: HomeAssistant, entityId: string) => speakerTwins(hass).toMa.get(entityId)

const ON = ['playing', 'paused']
/** What a player tells about what it plays */
const MEDIA = [
  'media_title', 'media_artist', 'media_album_name', 'media_album_artist', 'media_content_id', 'media_content_type', 'media_duration',
  'media_position', 'media_position_updated_at', 'media_channel', 'media_series_title', 'media_season', 'media_episode', 'media_track',
  'entity_picture', 'entity_picture_local', 'app_name', 'app_id',
]

const merged = new WeakMap<HassEntity, { native: HassEntity; entity: HassEntity }>()

/** Music Assistant streams to the speaker from its own server: an http address that carries its queue */
function streamsFromMa(native: HassEntity, ma: HassEntity) {
  const content = String(native.attributes.media_content_id ?? '')
  const queue = String(ma.attributes.active_queue ?? '')
  return /^https?:\/\//.test(content) && (!queue || content.includes(queue))
}

/**
 * The speaker's own player when it, not Music Assistant, says what is heard: Music Assistant's player is gone,
 * or the speaker plays something Music Assistant did not start (Spotify Connect from a phone, the Sonos app,
 * a cast) while Music Assistant still shows its own last track.
 */
export function speakerInCharge(hass: HomeAssistant, entity: HassEntity): HassEntity | undefined {
  const twin = nativeTwin(hass, entity.entity_id)
  const native = twin ? hass.states[twin] : undefined
  if (!native || native.state === 'unavailable') return undefined
  if (entity.state === 'unavailable') return native
  if (!ON.includes(native.state) || !native.attributes.media_title) return undefined
  if (!ON.includes(entity.state) || !entity.attributes.media_title) return native
  if (streamsFromMa(native, entity)) return undefined
  return native.attributes.media_title !== entity.attributes.media_title || native.state !== entity.state ? native : undefined
}

/**
 * Music Assistant's player as it should show: with what the speaker plays when only its own player knows it.
 * The same object comes back while neither changes, so cards re-render only when one does.
 */
export function withTwin(hass: HomeAssistant, entity: HassEntity): HassEntity {
  const native = speakerInCharge(hass, entity)
  if (!native) return entity
  const cached = merged.get(entity)
  if (cached?.native === native) return cached.entity
  const attributes = { ...entity.attributes }
  for (const key of MEDIA) {
    if (native.attributes[key] === undefined) delete attributes[key]
    else attributes[key] = native.attributes[key]
  }
  const result: HassEntity = { ...entity, state: native.state, attributes, last_changed: native.last_changed ?? entity.last_changed }
  merged.set(entity, { native, entity: result })
  return result
}
