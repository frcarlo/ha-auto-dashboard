// Each page goes to HA as a view strategy that carries the page it stands for. HA fetches the dashboard again
// whenever the connection comes back (a tablet waking up, a phone back in the app, HA restarting) and then builds
// every card anew: the page jumps to the top and an open window closes. A view strategy's page, though, is only
// built anew when it differs from the one shown, so with the page carried along nothing changes when nothing did.

/** The view strategy's type, as HA's config names it, and its element's name */
export const VIEW_STRATEGY_TYPE = 'harmony-strategy-view'
export const VIEW_STRATEGY_TAG = `ll-strategy-view-${VIEW_STRATEGY_TYPE}`
/** The view strategy's element under the name it had before, for pages saved back then */
export const LEGACY_VIEW_STRATEGY_TAG = 'll-strategy-view-auto-dashboard-view'

type View = Record<string, unknown>

/** What makes up a page's content; the rest (path, title, icon, visibility) stays where HA's tabs read it */
const CONTENT = new Set(['cards', 'sections', 'badges', 'header', 'footer'])

/** The pages as view strategies, each carrying its page */
export function asViewStrategies(views: View[]): View[] {
  return views.map(view => ({
    ...Object.fromEntries(Object.entries(view).filter(([key]) => !CONTENT.has(key) && key !== 'strategy')),
    strategy: { type: `custom:${VIEW_STRATEGY_TYPE}`, view },
  }))
}

/** The page a view strategy carries */
export function carriedView(config: { view?: View } | undefined): View {
  return config?.view ?? { cards: [] }
}
