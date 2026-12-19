// What the detail windows (cards/*-detail.ts) show besides the device itself: its battery, the readings, choices
// and buttons of the same device, and for a lock the door contact beside it. Hidden entities and configuration
// stay out; a window is no settings page.
import { entityAreaId, isMaintenanceButton } from './model'
import { deviceClassOf, domainOf } from './presentation'
import type { HassEntity, HomeAssistant } from './types'

/** The other entities of the entity's device, shown ones only */
export function deviceSiblings(hass: HomeAssistant, entityId: string): HassEntity[] {
  const device = hass.entities[entityId]?.device_id
  if (!device) return []
  return Object.values(hass.entities)
    .filter(e => e.device_id === device && e.entity_id !== entityId && !e.hidden && e.entity_category !== 'config')
    .map(e => hass.states[e.entity_id])
    .filter((e): e is HassEntity => !!e)
}

/** Battery in percent: the entity's own attribute, else a battery sensor of its device */
export function batteryLevel(hass: HomeAssistant, entity: HassEntity): number | undefined {
  const own = Number(entity.attributes.battery_level)
  if (entity.attributes.battery_level !== undefined && Number.isFinite(own)) return own
  const sensor = deviceSiblings(hass, entity.entity_id).find(e => domainOf(e.entity_id) === 'sensor' && deviceClassOf(e) === 'battery')
  const value = Number(sensor?.state)
  return sensor && sensor.state !== '' && Number.isFinite(value) ? value : undefined
}

/** The icon for a battery level, in steps of ten like HA's */
export function batteryIcon(level: number) {
  const step = Math.round(Math.min(100, Math.max(0, level)) / 10) * 10
  return step >= 100 ? 'mdi:battery' : step <= 0 ? 'mdi:battery-outline' : `mdi:battery-${step}`
}

/** Readings of the device beside the entity: sensors and on/off sensors, the battery left out (it shows on its own) */
export function deviceReadings(hass: HomeAssistant, entityId: string, max = 6): HassEntity[] {
  return deviceSiblings(hass, entityId)
    .filter(e => (domainOf(e.entity_id) === 'sensor' || domainOf(e.entity_id) === 'binary_sensor') && deviceClassOf(e) !== 'battery')
    .filter(e => hass.entities[e.entity_id]?.entity_category !== 'diagnostic' || deviceClassOf(e) !== undefined)
    .slice(0, max)
}

/** Choices of the device (a vacuum's suction power, its mopping) */
export const deviceChoices = (hass: HomeAssistant, entityId: string): HassEntity[] =>
  deviceSiblings(hass, entityId).filter(e => ['select', 'input_select'].includes(domainOf(e.entity_id)) && Array.isArray(e.attributes.options))

/** Buttons of the device to press, without the ones that only keep it running (identify, restart, update) */
export const deviceButtons = (hass: HomeAssistant, entityId: string): HassEntity[] =>
  deviceSiblings(hass, entityId).filter(e => ['button', 'input_button'].includes(domainOf(e.entity_id)) && !isMaintenanceButton(e))

const DOOR_CLASSES = ['door', 'opening', 'garage_door', 'window']

/** The door a lock keeps shut: a contact of its own device, else the one door contact in its room */
export function doorOf(hass: HomeAssistant, lockId: string): HassEntity | undefined {
  const isDoor = (e: HassEntity) => domainOf(e.entity_id) === 'binary_sensor' && DOOR_CLASSES.includes(String(deviceClassOf(e) ?? ''))
  const own = deviceSiblings(hass, lockId).find(isDoor)
  if (own) return own
  const area = entityAreaId(hass, lockId)
  if (!area) return undefined
  const inRoom = Object.values(hass.states).filter(e => isDoor(e) && entityAreaId(hass, e.entity_id) === area && !hass.entities[e.entity_id]?.hidden)
  return inRoom.length === 1 ? inRoom[0] : undefined
}

/** On/off sensors that mean danger when on; the window shows them red instead of in the accent */
export const ALARM_CLASSES = ['moisture', 'smoke', 'gas', 'carbon_monoxide', 'safety', 'problem', 'tamper', 'heat', 'cold', 'sound', 'vibration']

export type SensorChange = { s: string; lu: number }

/** Recorder's compact states, with timestamps in seconds, for both kinds of sensor. */
export async function sensorHistory(hass: HomeAssistant, id: string, since: number): Promise<SensorChange[]> {
  const result = await hass.callWS?.<Record<string, SensorChange[]>>({
    type: 'history/history_during_period', start_time: new Date(since).toISOString(), entity_ids: [id],
    minimal_response: true, no_attributes: true, significant_changes_only: false,
  })
  return result?.[id] ?? []
}

/** Sample statistics use every reading, even when the curve needs fewer points. */
export function readingStats(changes: SensorChange[]) {
  let min = Infinity, max = -Infinity, sum = 0
  const points: [number, number][] = []
  for (const { s, lu } of changes) {
    const value = Number(s)
    if (!s.trim() || !Number.isFinite(value)) continue
    min = Math.min(min, value)
    max = Math.max(max, value)
    sum += value
    points.push([lu * 1000, value])
  }
  if (!points.length) return undefined
  // Keep the peaks of each bucket so short spikes still agree with the reported extrema.
  const curve = [points[0]!]
  const stride = Math.ceil(points.length / 299)
  for (let i = 1; i < points.length - 1; i += stride) {
    let low = points[i]!, high = low
    for (let j = i + 1; j < Math.min(i + stride, points.length - 1); j++) {
      const point = points[j]!
      if (point[1] < low[1]) low = point
      if (point[1] > high[1]) high = point
    }
    if (low === high) curve.push(low)
    else curve.push(...(low[0] < high[0] ? [low, high] : [high, low]))
  }
  if (points.length > 1) curve.push(points[points.length - 1]!)
  return { min, max, avg: sum / points.length, points: curve }
}

const ARM_MODES = [
  [1, 'home', 'home'], [2, 'away', 'exit-run'], [4, 'night', 'weather-night'],
  [32, 'vacation', 'airplane'], [16, 'custom_bypass', 'shield-half-full'],
] as const

export function alarmModes(features: number) {
  return ARM_MODES.filter(([bit]) => features & bit)
}

export function helperControl(entity: HassEntity) {
  const domain = domainOf(entity.entity_id).replace(/^input_/, '')
  if (domain === 'number') return entity.attributes.mode === 'box' ? 'number' : 'range'
  if (domain === 'select') return Array.isArray(entity.attributes.options) && entity.attributes.options.length > 6 ? 'list' : 'chips'
  return domain
}
