// Own cards typed as YAML: what the editor hands over, as a list of cards. HA's YAML editor hands over an empty
// object when its text is empty, which means no cards, so emptying the editor removes them.

/** The cards, or undefined when something in it is not a card (each needs its type) */
export function cardList(raw: unknown): Record<string, unknown>[] | undefined {
  const empty = raw === undefined || raw === null || raw === '' ||
    (typeof raw === 'object' && !Array.isArray(raw) && Object.keys(raw as object).length === 0)
  const list = empty ? [] : Array.isArray(raw) ? raw : [raw]
  return list.every(c => c && typeof c === 'object' && typeof (c as { type?: unknown }).type === 'string')
    ? list as Record<string, unknown>[] : undefined
}
