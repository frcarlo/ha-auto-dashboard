// Preset Heating Schedule (custom integration preset_schedule): weekly plans per zone that switch thermostat presets
// (frost, eco, comfort, boost) instead of a schedule helper's on and off. Where it is installed, its plans take the
// place of the schedule helpers on the climate page: the helpers it was imported from no longer drive anything.
// The entities tell what each zone wants now; the weeks come from the integration's own websocket subscription,
// the same its sidebar panel uses, which every user may read. Changing a plan stays in that panel.
import { t, type Key } from './i18n'
import { allEntities, type Hide } from './model'
import type { HassEntity, HomeAssistant } from './types'

export const PS_DOMAIN = 'preset_schedule'
/** The integration's sidebar panel */
export const PS_PANEL = '/preset-schedule'
export const PS_PRESETS = ['frost', 'eco', 'comfort', 'boost'] as const
export type PsPreset = (typeof PS_PRESETS)[number]
export const PS_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type PsDay = (typeof PS_DAYS)[number]
const DAY_MINUTES = 24 * 60

/** A block as the integration keeps it: it runs from its start until the next block's */
export interface PsBlock { start: number; preset: string }
export interface PsInterval { start: number; end: number }

export interface PsZone {
  id: string
  name: string
  icon?: string
  thermostats: string[]
  boost: boolean
  enabled: boolean
  week: Partial<Record<PsDay, PsBlock[]>>
}

export interface PsThermostat {
  entity_id: string
  zone: string
  preset: string | null
  available: boolean
  /** manual: turned by hand, back at `until`; kept: frost or boost set by someone else, until back to schedule */
  hold: 'manual' | 'kept' | 'unavailable' | null
  until: string | null
}

/** What preset_schedule/subscribe sends */
export interface PsState {
  active: boolean
  boost: { enabled: boolean; week: Partial<Record<PsDay, PsInterval[]>> }
  zones: PsZone[]
  thermostats: Record<string, PsThermostat>
}

/** The integration's entities, by what they are: the same keys in every language */
export interface PsEntities {
  /** sensor.<zone>_preset, one per zone */
  zones: string[]
  /** Off: dry run, nothing is set */
  control?: string
  boost?: string
  /** Automatic, home or away */
  presence?: string
}

const ofPlatform = (hass: HomeAssistant, e: HassEntity) => hass.entities[e.entity_id]?.platform === PS_DOMAIN
const keyOf = (hass: HomeAssistant, e: HassEntity) => hass.entities[e.entity_id]?.translation_key

/** The integration's entities, or undefined when it is not installed (or its zones are hidden) */
export function presetSchedule(hass: HomeAssistant, hide: Hide = {}): PsEntities | undefined {
  const own = allEntities(hass, hide).filter(e => ofPlatform(hass, e))
  const zones = own.filter(e => e.entity_id.startsWith('sensor.') && keyOf(hass, e) === 'preset' && Array.isArray(e.attributes.thermostats))
  if (!zones.length) return undefined
  const find = (domain: string, key: string) => own.find(e => e.entity_id.startsWith(`${domain}.`) && keyOf(hass, e) === key)?.entity_id
  const control = find('switch', 'control')
  const boost = find('switch', 'boost')
  const presence = find('select', 'presence_mode')
  return {
    zones: zones.map(e => e.entity_id),
    ...(control ? { control } : {}),
    ...(boost ? { boost } : {}),
    ...(presence ? { presence } : {}),
  }
}

/** The zone sensor whose plan switches one of these thermostats */
export function zoneOf(hass: HomeAssistant, zones: string[], climates: string[]): string | undefined {
  return zones.find(id => {
    const thermostats = hass.states[id]?.attributes.thermostats
    return Array.isArray(thermostats) && thermostats.some((c: string) => climates.includes(c))
  })
}

/** A day's blocks as runs from start to end, the last one until midnight */
export function runsOf(blocks: PsBlock[] = []): { from: number; to: number; preset: string }[] {
  const sorted = [...blocks].sort((a, b) => a.start - b.start)
  return sorted.map((b, i) => ({ from: b.start, to: sorted[i + 1]?.start ?? DAY_MINUTES, preset: b.preset }))
}

/**
 * The day as it runs: in the boost window a zone that takes part is on boost over its eco and comfort; frost stays
 * frost. Neighbouring runs of the same preset are joined.
 */
export function effectiveRuns(blocks: PsBlock[] | undefined, boost: PsInterval[] = []): { from: number; to: number; preset: string; boosted?: boolean }[] {
  const cuts = new Set<number>([0, DAY_MINUTES])
  for (const r of runsOf(blocks)) cuts.add(r.from)
  for (const b of boost) { cuts.add(Math.max(0, b.start)); cuts.add(Math.min(DAY_MINUTES, b.end)) }
  const points = [...cuts].sort((a, b) => a - b)
  const runs = runsOf(blocks)
  const out: { from: number; to: number; preset: string; boosted?: boolean }[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const from = points[i]!, to = points[i + 1]!
    const base = runs.find(r => r.from <= from && from < r.to)?.preset
    if (!base) continue
    const boosted = base !== 'frost' && boost.some(b => b.start <= from && from < b.end)
    const preset = boosted ? 'boost' : base
    const last = out[out.length - 1]
    if (last && last.to === from && last.preset === preset && !!last.boosted === boosted) last.to = to
    else out.push({ from, to, preset, ...(boosted ? { boosted } : {}) })
  }
  return out
}

/** The integration's day of a date: Monday first */
export const psDayOf = (date: Date): PsDay => PS_DAYS[(date.getDay() + 6) % 7]!

const presetName = (hass: HomeAssistant | undefined, preset: string) =>
  (PS_PRESETS as readonly string[]).includes(preset) ? t(hass, `preset.${preset}` as Key) : preset

/** "22:00", or "Do 05:30" when it is not today */
function when(hass: HomeAssistant, iso: string, now: Date): string | undefined {
  const at = Date.parse(iso)
  if (!Number.isFinite(at)) return undefined
  const lang = hass.locale?.language ?? hass.language
  const date = new Date(at)
  const time = date.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })
  return date.toDateString() === now.toDateString() ? time
    : `${date.toLocaleDateString(lang, { weekday: 'short' }).replace(/\.$/, '')} ${time}`
}

/**
 * What a zone does, for a line: "Komfort bis 22:00, dann Eco". For the room's own thermostats a hold comes first:
 * turned by hand, or frost or boost kept until someone goes back to the plan.
 */
export function zoneStatus(hass: HomeAssistant, sensorId: string, thermostats?: string[], now = new Date()):
  { preset?: string; text: string; hold?: 'manual' | 'kept' } {
  const e = hass.states[sensorId]
  if (!e || !(PS_PRESETS as readonly string[]).includes(e.state)) return { text: '' }
  const mine = (key: 'manual' | 'kept') => {
    const list = Array.isArray(e.attributes[key]) ? e.attributes[key] as string[] : []
    return thermostats ? list.some(c => thermostats.includes(c)) : list.length > 0
  }
  if (mine('manual')) return { preset: e.state, hold: 'manual', text: t(hass, 'ps.manual') }
  if (mine('kept')) return { preset: e.state, hold: 'kept', text: t(hass, 'ps.kept') }
  const name = presetName(hass, e.state)
  const next = e.attributes.next_change ? when(hass, String(e.attributes.next_change), now) : undefined
  const then = e.attributes.next_preset ? presetName(hass, String(e.attributes.next_preset)) : undefined
  return {
    preset: e.state,
    text: next && then ? t(hass, 'ps.until_then', { preset: name, time: next, next: then }) : name,
  }
}
