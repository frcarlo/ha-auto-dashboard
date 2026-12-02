// The player popped out of the browser: Chrome and Edge can open a small window of the page's own that stays on top
// of all others (Document Picture-in-Picture), which can be moved anywhere on the desktop. The player in it is the
// same card as in the window on the dashboard and runs in the dashboard's tab, which feeds it HA's states; when the
// tab closes, so does the player.
//
// Our cards and HA's own (ha-icon) give their shadow roots style sheets made in HA's document, which another
// document refuses. While a window is open, sheets set on a shadow root in it are copied into its document first.
import type { HomeAssistant } from './types'

interface PipApi {
  window: Window | null
  requestWindow(options?: { width?: number; height?: number; disallowReturnToOpener?: boolean; preferInitialWindowPlacement?: boolean }): Promise<Window>
}

const api = () => (window as unknown as { documentPictureInPicture?: PipApi }).documentPictureInPicture

/** The browser has the windows, and the screen is wide enough for one beside the page */
export const canPopOut = () => !!api() && !matchMedia('(max-width: 600px)').matches

/** Whatever takes HA's states in the window */
type Fed = HTMLElement & { hass?: unknown }

let current: { win: Window; el: Fed; feed: number } | undefined

/** HA's states to the player in the window; the dashboard's windows call it on every change */
export function feedPopOut(hass?: HomeAssistant) {
  if (current && hass && current.el.hass !== hass) current.el.hass = hass
}

// ---- Style sheets across documents ----

const copies = new WeakMap<Document, WeakMap<CSSStyleSheet, CSSStyleSheet>>()
const foreign = new WeakSet<Document>()
let patched = false

const cssOf = (sheet: CSSStyleSheet) => {
  try { return [...sheet.cssRules].map(r => r.cssText).join('\n') } catch { return '' }
}

/** The sheet as one made in that document, made once */
function copyFor(doc: Document, sheet: CSSStyleSheet): CSSStyleSheet {
  let map = copies.get(doc)
  if (!map) copies.set(doc, map = new WeakMap())
  let copy = map.get(sheet)
  if (!copy) {
    const Sheet = (doc.defaultView as (Window & typeof globalThis) | null)?.CSSStyleSheet ?? CSSStyleSheet
    copy = new Sheet()
    copy.replaceSync(cssOf(sheet))
    map.set(sheet, copy)
    // A copy set again (Lit sets the same list) passes as it is
    map.set(copy, copy)
  }
  return copy
}

/** Shadow roots in a popped-out window get the sheets copied into its document; elsewhere nothing changes */
function patchSheets() {
  if (patched) return
  const desc = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'adoptedStyleSheets')
  if (!desc?.set || !desc.get) return
  patched = true
  Object.defineProperty(ShadowRoot.prototype, 'adoptedStyleSheets', {
    configurable: true,
    enumerable: desc.enumerable,
    get() { return desc.get!.call(this) },
    set(sheets: CSSStyleSheet[]) {
      const doc = (this as ShadowRoot).ownerDocument
      desc.set!.call(this, foreign.has(doc) ? [...sheets].map(s => copyFor(doc, s)) : sheets)
    },
  })
}

/** HA's page styles and theme into the window: fonts, HA's variables, light or dark */
function copyPage(doc: Document) {
  const css = [...document.styleSheets].map(cssOf).join('\n')
  const style = doc.createElement('style')
  style.textContent = `${css}
    html, body { margin: 0; height: 100%; }
    body { overflow: hidden; }`
  doc.head.append(style)
  if (document.adoptedStyleSheets.length) doc.adoptedStyleSheets = document.adoptedStyleSheets.map(s => copyFor(doc, s))
  const html = document.documentElement
  doc.documentElement.style.cssText = html.style.cssText
  doc.documentElement.className = html.className
  doc.documentElement.lang = html.lang
  doc.title = document.title
}

/**
 * Opens the window with the element in it (made in HA's document, so it is one of ours) and returns false when the
 * browser refused. Opening another replaces the one open.
 */
export async function popOut(el: Fed, hass: HomeAssistant | undefined, size: { width: number; height: number }): Promise<boolean> {
  const pip = api()
  if (!pip) return false
  let win: Window
  try {
    win = await pip.requestWindow({ ...size, preferInitialWindowPlacement: true })
  } catch {
    return false
  }
  closePopOut()
  patchSheets()
  const doc = win.document
  foreign.add(doc)
  copyPage(doc)
  el.hass = hass
  doc.body.append(el)
  // Without a dashboard showing (another HA page), HA's root element still has the states
  const feed = window.setInterval(() => {
    feedPopOut((document.querySelector('home-assistant') as (HTMLElement & { hass?: HomeAssistant }) | null)?.hass)
  }, 1000)
  current = { win, el, feed }
  win.addEventListener('pagehide', () => {
    if (current?.win !== win) return
    window.clearInterval(feed)
    current = undefined
  }, { once: true })
  return true
}

export function closePopOut() {
  if (!current) return
  const { win, feed } = current
  window.clearInterval(feed)
  current = undefined
  win.close()
}
