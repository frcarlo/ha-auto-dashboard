// Devices with many settings of their own (a coffee machine, a heat pump, a robot vacuum, a 3D printer) as one card
// on their room page instead of a tile per setting scattered over Switches, Selects, Buttons and Sensors.
// The card shows the device's state, a few readings and its main action; a tap opens all its settings.
import { domainOf } from './presentation'
import { isMaintenanceButton, isOutlet } from './model'
import type { HassEntity, HomeAssistant } from './types'

export interface DeviceCard {
  device: string
  area: string
  /** The entity whose state the card leads with: the vacuum, the main switch, … */
  main?: string
  /** Everything of the device the card covers, controls first */
  entities: string[]
}

/** A device with one of these is shown by their own tiles and cards, which know them better */
const OWN_CARDS = new Set(['light', 'cover', 'climate', 'media_player', 'lock', 'camera', 'alarm_control_panel', 'remote', 'calendar', 'todo', 'weather', 'update', 'event', 'image', 'device_tracker', 'person'])
/** Settings and actions a device offers */
const CONTROLS = new Set(['switch', 'select', 'input_select', 'number', 'input_number', 'button', 'input_button', 'fan', 'vacuum', 'lawn_mower', 'water_heater', 'valve', 'humidifier', 'siren', 'text', 'time', 'input_boolean'])
/** Settings that only tune a device; on their own they make no device card (a presence sensor's sensitivities) */
const TUNING = new Set(['select', 'input_select', 'number', 'input_number', 'text', 'time'])
/** A device that reports these is a sensor first: its state belongs to Motion, Windows & doors or Safety on the page */
const SENSING = new Set(['motion', 'occupancy', 'presence', 'door', 'window', 'opening', 'garage_door', 'smoke', 'gas', 'moisture', 'carbon_monoxide', 'safety', 'tamper', 'vibration', 'sound'])
/** What the card leads with, in this order */
const MAIN = ['vacuum', 'lawn_mower', 'water_heater', 'humidifier', 'fan', 'valve', 'switch']
/** At least this many settings, and this many entities in all, make a device card */
const MIN_CONTROLS = 2
const MIN_ENTITIES = 4

const isControl = (e: HassEntity) => {
  const domain = domainOf(e.entity_id)
  if (!CONTROLS.has(domain)) return false
  return !((domain === 'button' || domain === 'input_button') && isMaintenanceButton(e))
}

/** Readings worth a row: numbers with a unit, states with a class, on/off sensors */
const isReading = (e: HassEntity) => {
  const domain = domainOf(e.entity_id)
  if (domain === 'binary_sensor') return true
  if (domain !== 'sensor') return false
  return e.attributes.unit_of_measurement !== undefined || e.attributes.device_class !== undefined || e.state.length <= 40
}

/**
 * The devices of a room that get a card: among the room's shown entities (hidden, diagnostic and configuration
 * entities are already out), those with two settings or more, one of them something to operate (a switch, a button,
 * the vacuum), and four entities in all. Left as they are: devices with something that has a card of its own
 * (a light, a thermostat, a TV), sockets, sensors (a presence sensor with its sensitivities) and devices in `taken`,
 * which another card shows already (an appliance, a TV, a pupil's timetable).
 */
export function findDeviceCards(hass: HomeAssistant, areaId: string, entities: HassEntity[], taken: Set<string> = new Set()): DeviceCard[] {
  const byDevice = new Map<string, HassEntity[]>()
  for (const e of entities) {
    const device = hass.entities[e.entity_id]?.device_id
    if (!device) continue
    const list = byDevice.get(device)
    if (list) list.push(e)
    else byDevice.set(device, [e])
  }
  const cards: DeviceCard[] = []
  for (const [device, list] of byDevice) {
    if (taken.has(device) || hass.devices[device]?.entry_type === 'service') continue
    if (list.some(e => OWN_CARDS.has(domainOf(e.entity_id)) || isOutlet(e, hass))) continue
    if (list.some(e => domainOf(e.entity_id) === 'binary_sensor' && SENSING.has(String(e.attributes.device_class ?? '')))) continue
    const controls = list.filter(isControl)
    if (controls.every(e => TUNING.has(domainOf(e.entity_id)))) continue
    const readings = list.filter(e => !isControl(e) && isReading(e))
    if (controls.length < MIN_CONTROLS || controls.length + readings.length < MIN_ENTITIES) continue
    const main = MAIN.map(domain => controls.find(e => domainOf(e.entity_id) === domain)).find(Boolean)
    cards.push({ device, area: areaId, ...(main ? { main: main.entity_id } : {}), entities: [...controls, ...readings].map(e => e.entity_id) })
  }
  return cards.sort((a, b) => deviceLabel(hass, a.device).localeCompare(deviceLabel(hass, b.device)))
}

/**
 * A device's settings and readings for the settings window, as one more card shows them: what an appliance's card
 * leaves out (its switches and buttons), reached with a tap on that card. Nothing to operate: no window.
 */
export function deviceSettings(hass: HomeAssistant, device: string, areaId: string, entities: HassEntity[]): DeviceCard | undefined {
  const own = entities.filter(e => hass.entities[e.entity_id]?.device_id === device)
  // A plug-only appliance: the plug's switch stays a socket
  if (own.some(e => isOutlet(e, hass))) return undefined
  const controls = own.filter(isControl)
  if (!controls.length) return undefined
  const readings = own.filter(e => !isControl(e) && isReading(e))
  return { device, area: areaId, entities: [...controls, ...readings].map(e => e.entity_id) }
}

export const deviceLabel = (hass: HomeAssistant, device: string) =>
  hass.devices[device]?.name_by_user ?? hass.devices[device]?.name ?? device

