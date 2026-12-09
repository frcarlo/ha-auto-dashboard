// When HA should build the dashboard anew. HA's frontend does so whenever its list of entities, devices, areas or
// floors is a new object, and a new object comes with every change to any entry: a device reporting new firmware,
// an integration touching its devices, a timestamp. Each time, every card is made anew: the music page loses where
// it was, and HA, which keeps the view by its position, may show another page when the list of pages shifted.
// So the dashboard is built anew only when something it is made of changed: an entity, a device's room or name,
// an area, a floor. Versions and timestamps don't count.
import type { HomeAssistant } from './types'

type Registry = 'entities' | 'devices' | 'areas' | 'floors'
const REGISTRIES: Registry[] = ['entities', 'devices', 'areas', 'floors']

/** Fields that change without anything on the dashboard changing */
const VOLATILE = new Set(['modified_at', 'created_at', 'sw_version', 'hw_version', 'serial_number', 'configuration_url', 'connections'])

const prints = new WeakMap<object, string>()

/** What of a registry the dashboard is made of, as one string; worked out once per registry object */
export function fingerprint(registry: Record<string, unknown> | undefined): string {
  if (!registry) return ''
  const known = prints.get(registry)
  if (known !== undefined) return known
  const print = JSON.stringify(Object.keys(registry).sort().map(id => {
    const entry = registry[id]
    if (!entry || typeof entry !== 'object') return [id, entry]
    return [id, Object.keys(entry).filter(k => !VOLATILE.has(k)).sort().map(k => [k, (entry as Record<string, unknown>)[k]])]
  }))
  prints.set(registry, print)
  return print
}

/** Whether a change between the two states of HA needs the dashboard built anew */
export function shouldRegenerate(oldHass: HomeAssistant | undefined, newHass: HomeAssistant | undefined): boolean {
  if (!oldHass || !newHass) return true
  return REGISTRIES.some(key => {
    const before = oldHass[key] as Record<string, unknown> | undefined
    const after = newHass[key] as Record<string, unknown> | undefined
    return before !== after && fingerprint(before) !== fingerprint(after)
  })
}
