// Floating bar, the dashboard's only navigation: bottom (default), top, or a side rail left/right. Rendered into document.body so no ancestor (transforms,
// container queries) can break position: fixed. In place it only leaves a spacer.
import { css, html, render } from 'lit'
import { BaseCard, type BaseConfig } from './base'
import { tokens } from '../styles/tokens'
import { t } from '../i18n'
import type { NavPosition } from '../types'
import { PALETTE_VARS, haGlassVars, haThemeVars } from '../styles/palette'
import './face'
import type { AdFace, FaceSettings } from './face'
import { AdPopup } from './popup'
import type { Popup } from '../popups'
import { AdSpotlight } from './spotlight'
import { AdMoreInfo } from './more-info'
import type { MoreInfoSettings } from '../more-info'
import type { SearchSettings } from '../search'
import { AdGoodNight } from './good-night'
import type { GoodNightSettings } from '../good-night'
import { AdAnnounce } from './announce'
import type { AnnounceSettings } from '../announce'

export interface NavItem {
  path: string
  icon: string
  label: string
}

interface NavBarConfig extends BaseConfig {
  items: NavItem[]
  position?: NavPosition
  /** false: HA's header and sidebar keep their theme when an accent color is set */
  ha_colors?: boolean
  /** The face after a while without a touch; the bar is on every page, so it carries it */
  face?: FaceSettings
  /** Windows that open when something happens (the doorbell rings); carried by the bar for the same reason */
  popups?: Popup[]
  /** The quick search behind the magnifier: the shown rooms and the dashboard's filters; unset hides it */
  search?: SearchSettings
  /** Own cards or the player in place of HA's dialog; carried by the bar so every page has them */
  more_info?: MoreInfoSettings
  /** The good-night check, opened by its button in the scenes row; unset when the dashboard has none */
  good_night?: GoodNightSettings
  /** The announcement window, opened from the button in Home's scenes row */
  announce?: AnnounceSettings
}


const barStyles = css`
  :host {
    position: fixed; z-index: 5; bottom: calc(12px + env(safe-area-inset-bottom));
    left: 50%; transform: translateX(-50%); width: min(520px, calc(100vw - 24px));
  }
  nav {
    display: flex; justify-content: space-around; padding: 6px; border-radius: 26px;
    background: var(--ad-glass-bg); backdrop-filter: var(--ad-glass-blur, blur(30px) saturate(140%)); -webkit-backdrop-filter: var(--ad-glass-blur, blur(30px) saturate(140%));
    box-shadow: 0 10px 36px rgba(0, 0, 0, 0.28), inset 0 1px 0 var(--ad-glass-hi);
  }
  a {
    flex: 1; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 6px 0; border-radius: 20px;
    color: rgba(var(--ad-on-surface), 0.55); text-decoration: none; font-size: var(--ad-fs-xs); letter-spacing: 0.02em;
    -webkit-tap-highlight-color: transparent;
  }
  a ha-icon { --mdc-icon-size: 22px; }
  /* The quick search: only a magnifier, so it takes less room than a page */
  .search {
    all: unset; box-sizing: border-box; flex: 0 0 48px; display: grid; place-items: center; border-radius: 20px; cursor: pointer;
    color: rgba(var(--ad-on-surface), 0.55); -webkit-tap-highlight-color: transparent;
  }
  .search:hover { color: rgb(var(--ad-on-surface)); background: rgba(var(--ad-on-surface), 0.08); }
  .search:focus-visible { outline: 2px solid rgb(var(--ad-primary)); }
  .search ha-icon { --mdc-icon-size: 24px; }
  a[aria-current=page] { color: rgb(var(--ad-primary)); background: rgba(var(--ad-primary), 0.12); }
  /* On a phone the bar keeps five pages; the rest open above it from "More" */
  .sheet {
    position: absolute; left: 0; right: 0; bottom: calc(100% + 8px); display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px;
    padding: 8px; border-radius: 24px;
    background: var(--ad-glass-bg); backdrop-filter: var(--ad-glass-blur, blur(30px) saturate(140%)); -webkit-backdrop-filter: var(--ad-glass-blur, blur(30px) saturate(140%));
    box-shadow: 0 10px 36px rgba(0, 0, 0, 0.28), inset 0 1px 0 var(--ad-glass-hi);
  }
  :host([pos=top]) .sheet { bottom: auto; top: calc(100% + 8px); }
  .sheet a { padding: 12px 0; font-size: var(--ad-fs-xs); }
  a.more[aria-expanded=true] { color: rgb(var(--ad-on-surface)); background: rgba(var(--ad-on-surface), 0.1); }

  :host([pos=top]) { bottom: auto; top: calc(var(--header-height, 56px) + env(safe-area-inset-top) + 12px); }
  /* Side rails need room next to the cards; narrower screens keep the bottom bar */
  @media (min-width: 1024px) {
    :host([pos=left]), :host([pos=right]) { width: auto; bottom: auto; top: 50%; transform: translateY(-50%); }
    /* --ad-offset is the width of HA's sidebar, measured at runtime */
    :host([pos=left]) { left: calc(var(--ad-offset, 0px) + 12px); }
    :host([pos=right]) { left: auto; right: 12px; }
    :host([pos=left]) nav, :host([pos=right]) nav { flex-direction: column; gap: 2px; }
    :host([pos=left]) a, :host([pos=right]) a { flex: none; width: 64px; padding: 8px 0; }
    :host([pos=left]) .search, :host([pos=right]) .search { flex: none; width: 64px; height: 48px; }
  }

  /* Paper: a plain sheet with a hairline; the page you are on in ink, marked by a short signal line */
  :host([paper]) nav, :host([paper]) .sheet {
    border-radius: 12px; background: var(--ad-surface); backdrop-filter: none; -webkit-backdrop-filter: none;
    box-shadow: inset 0 0 0 1px var(--ad-edge), 0 6px 20px rgba(0, 0, 0, 0.08);
  }
  :host([paper]) a, :host([paper]) .search { position: relative; border-radius: 8px; }
  :host([paper]) a[aria-current=page] { color: rgb(var(--ad-on-surface)); background: none; font-weight: 600; }
  :host([paper]) a[aria-current=page]::after {
    content: ''; position: absolute; left: 50%; bottom: 1px; width: 18px; height: 2px; margin-left: -9px; background: rgb(var(--ad-warning));
  }
  :host([paper]) a.more[aria-expanded=true] { background: rgba(var(--ad-on-surface), 0.06); }

  /* The same circular active icon on a horizontal bar and a vertical rail. */
  :host([noir]) nav, :host([noir]) .sheet {
    background: color-mix(in srgb, var(--ad-surface) 70%, transparent);
    box-shadow: var(--ad-shadow), var(--ad-glass-rim);
  }
  :host([noir]) nav { border-radius: var(--ad-pill); align-items: center; }
  :host([noir]) nav a { min-width: 0; padding: 0; font-size: 0; gap: 0; border-radius: var(--ad-pill); }
  :host([noir]) nav .search { flex: 0 0 44px; }
  :host([noir]) a ha-icon {
    display: grid; place-items: center; width: min(44px, 100%); height: auto; aspect-ratio: 1; border-radius: 50%;
  }
  :host([noir]) a[aria-current=page] { background: transparent; }
  :host([noir]) a[aria-current=page] ha-icon {
    color: rgb(var(--ad-on-primary)); background: rgb(var(--ad-primary)); box-shadow: 0 3px 16px rgba(var(--ad-primary), 0.35);
  }
  @media (min-width: 1024px) {
    :host([noir]:is([pos=left], [pos=right])) nav { justify-content: flex-start; gap: 4px; max-height: calc(100dvh - 100px); overflow-y: auto; scrollbar-width: none; }
    :host([noir]:is([pos=left], [pos=right])) nav a { width: 44px; }
  }
`

let bar: HTMLElement | undefined
let users = 0
/** Whether the pages behind "More" are open */
let moreOpen = false
/** Below this width the bar is a phone's: five pages and "More" */
const PHONE = 768
/** Up to this many pages fit a phone's bar without "More" */
const PHONE_SLOTS = 6
/** The face, one for the whole dashboard like the bar, so switching pages keeps its wait running */
let face: AdFace | undefined

function placeFace(settings: FaceSettings | undefined, from: HTMLElement, hass: unknown) {
  if (!settings) {
    face?.remove()
    face = undefined
    return
  }
  if (!face) {
    face = document.createElement('ad-face') as AdFace
    document.body.appendChild(face)
  }
  if (JSON.stringify(face.settings) !== JSON.stringify(settings)) face.settings = settings
  face.hass = hass as AdFace['hass']
  face.toggleAttribute('dark', from.hasAttribute('dark'))
  for (const name of PALETTE_VARS) {
    const value = from.style.getPropertyValue(name)
    if (value) face.style.setProperty(name, value)
    else face.style.removeProperty(name)
  }
}

/** The popup window, one for the whole dashboard, so a ring is seen on whatever page is open */
let popup: AdPopup | undefined

function placePopup(config: NavBarConfig | undefined, hass: unknown) {
  if (!config?.popups?.length) {
    popup?.remove()
    popup = undefined
    return
  }
  if (!popup) {
    if (!customElements.get('ad-popup')) customElements.define('ad-popup', AdPopup)
    popup = document.createElement('ad-popup') as AdPopup
    // Inside HA's own tree, not in body: HA's camera player gets its connection from there (Lit context) and
    // stays black without it
    const ha = document.querySelector('home-assistant')?.shadowRoot
    ;(ha ?? document.body).appendChild(popup)
  }
  const next = { type: 'popup', popups: config.popups, theme: config.theme, look: config.look, glass: config.glass, primary_color: config.primary_color, access: config.access }
  if (JSON.stringify(popup.config) !== JSON.stringify(next)) popup.setConfig(next)
  popup.hass = hass as AdPopup['hass']
}

/** The dashboard's popup element, for the dev harness */
export const popupElement = () => popup

/** The window in place of HA's dialog, one for the whole dashboard */
let moreInfo: AdMoreInfo | undefined

function placeMoreInfo(config: NavBarConfig | undefined, hass: unknown) {
  if (!config?.more_info) {
    moreInfo?.remove()
    moreInfo = undefined
    return
  }
  if (!moreInfo) {
    if (!customElements.get('ad-more-info')) customElements.define('ad-more-info', AdMoreInfo)
    moreInfo = document.createElement('ad-more-info') as AdMoreInfo
    // In HA's tree like the popup: HA's own cards in it get their connection from there
    const ha = document.querySelector('home-assistant')?.shadowRoot
    ;(ha ?? document.body).appendChild(moreInfo)
  }
  const next = { type: 'more-info', ...config.more_info, theme: config.theme, look: config.look, glass: config.glass, primary_color: config.primary_color, access: config.access }
  if (JSON.stringify(moreInfo.config) !== JSON.stringify(next)) moreInfo.setConfig(next)
  moreInfo.hass = hass as AdMoreInfo['hass']
}

/** The dashboard's window in place of HA's dialog, for the dev harness */
export const moreInfoElement = () => moreInfo

/** The quick search, one for the dashboard; inside HA's tree like the popup, so the details dialog it opens reaches HA */
let spotlight: AdSpotlight | undefined

function placeSpotlight(config: NavBarConfig | undefined, hass: unknown) {
  if (!config?.search) {
    spotlight?.remove()
    spotlight = undefined
    return
  }
  if (!spotlight) {
    if (!customElements.get('ad-spotlight')) customElements.define('ad-spotlight', AdSpotlight)
    spotlight = document.createElement('ad-spotlight') as AdSpotlight
    const ha = document.querySelector('home-assistant')?.shadowRoot
    ;(ha ?? document.body).appendChild(spotlight)
  }
  const pages = config.items.map(({ path, icon, label }) => ({ path, icon, label }))
  const next = { type: 'spotlight', search: config.search, pages, theme: config.theme, look: config.look, glass: config.glass, primary_color: config.primary_color, access: config.access }
  if (JSON.stringify(spotlight.config) !== JSON.stringify(next)) spotlight.setConfig(next)
  spotlight.hass = hass as AdSpotlight['hass']
}

/** The good-night window, one for the dashboard; in HA's tree like the search, so HA's dialogs reach it */
let goodNight: AdGoodNight | undefined

function placeGoodNight(config: NavBarConfig | undefined, hass: unknown) {
  if (!config?.good_night) {
    goodNight?.remove()
    goodNight = undefined
    return
  }
  if (!goodNight) {
    if (!customElements.get('ad-good-night')) customElements.define('ad-good-night', AdGoodNight)
    goodNight = document.createElement('ad-good-night') as AdGoodNight
    const ha = document.querySelector('home-assistant')?.shadowRoot
    ;(ha ?? document.body).appendChild(goodNight)
  }
  const next = { type: 'good-night', good_night: config.good_night, theme: config.theme, look: config.look, glass: config.glass, primary_color: config.primary_color, access: config.access }
  if (JSON.stringify(goodNight.config) !== JSON.stringify(next)) goodNight.setConfig(next)
  goodNight.hass = hass as AdGoodNight['hass']
}

/** The announcement window, one for the dashboard, placed like the good-night window */
let announce: AdAnnounce | undefined

function placeAnnounce(config: NavBarConfig | undefined, hass: unknown) {
  if (!config?.announce) {
    announce?.remove()
    announce = undefined
    return
  }
  if (!announce) {
    if (!customElements.get('ad-announce')) customElements.define('ad-announce', AdAnnounce)
    announce = document.createElement('ad-announce') as AdAnnounce
    const ha = document.querySelector('home-assistant')?.shadowRoot
    ;(ha ?? document.body).appendChild(announce)
  }
  const next = { type: 'announce', announce: config.announce, theme: config.theme, look: config.look, glass: config.glass, primary_color: config.primary_color, access: config.access }
  if (JSON.stringify(announce.config) !== JSON.stringify(next)) announce.setConfig(next)
  announce.hass = hass as AdAnnounce['hass']
}

let sidebarObserver: ResizeObserver | undefined

/**
 * The view that got room for a side rail. Module-wide like the bar: when HA rebuilds a view's cards,
 * the new nav card joins before the old one leaves, so the old one must not take the room away again.
 */
let paddedView: HTMLElement | undefined

function pad(view: HTMLElement | undefined, side: 'left' | 'right' | undefined) {
  if (paddedView && paddedView !== view) {
    paddedView.style.paddingLeft = ''
    paddedView.style.paddingRight = ''
  }
  paddedView = view
  if (!view) return
  view.style.paddingLeft = side === 'left' ? '88px' : ''
  view.style.paddingRight = side === 'right' ? '88px' : ''
}

/** HA variables this dashboard changed on <home-assistant>, with the inline values they had before. */
let haColors: Map<string, string> | undefined

/**
 * Colors HA's own UI (header, sidebar, dialogs) while the dashboard is open. The variables go inline on
 * <home-assistant>, above the theme HA sets on <html>, and are put back when the dashboard closes.
 */
function tintHa(vars: Record<string, string> | undefined) {
  const root = document.querySelector('home-assistant') as HTMLElement | null
  if (!root) return
  if (haColors) for (const [name, before] of haColors) before ? root.style.setProperty(name, before) : root.style.removeProperty(name)
  haColors = undefined
  if (!vars) return
  haColors = new Map(Object.keys(vars).map(name => [name, root.style.getPropertyValue(name)]))
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value)
}

function haSidebar() {
  const main = document.querySelector('home-assistant')?.shadowRoot?.querySelector('home-assistant-main')
  return main?.shadowRoot?.querySelector('ha-sidebar') ?? undefined
}

/** Right edge of HA's sidebar, so a left rail doesn't sit on top of it. */
function sidebarRight() {
  return Math.max(0, haSidebar()?.getBoundingClientRect().right ?? 0)
}

function currentView() {
  return location.pathname.split('/')[2] ?? ''
}

export class AdNavBar extends BaseCard<NavBarConfig> {
  static styles = [tokens, css`
    /* Keeps cards clear of the floating bar; side rails need no space in the flow */
    :host { display: block; height: 72px; }
    @media (min-width: 1024px) {
      :host([pos=left]), :host([pos=right]) { height: 0; }
    }
  `]

  private onLocation = () => { moreOpen = false; this.paint() }
  private onResize = () => this.paint()
  /** A tap anywhere outside the bar closes "More" */
  private onPointer = (e: Event) => {
    if (!moreOpen || (bar && e.composedPath().includes(bar))) return
    moreOpen = false
    this.paint()
  }

  /** HA's sections view this card lives in, found across shadow roots. */
  private findView(): HTMLElement | undefined {
    let node: Node | null = this
    while (node) {
      node = node.parentNode ?? (node instanceof ShadowRoot ? node.host : null)
      if (node instanceof HTMLElement && node.tagName === 'HUI-SECTIONS-VIEW') return node
    }
    return undefined
  }

  /** A side rail floats over the outer card column, so the view gives it room. */
  private padView() {
    const side = this.config?.position === 'left' || this.config?.position === 'right' ? this.config.position : undefined
    const view = this.findView()
    if (!view) return
    pad(view, side && window.innerWidth >= 1024 ? side : undefined)
  }

  getGridOptions() {
    return { columns: 'full', rows: 'auto' }
  }

  getCardSize() {
    return 0
  }

  connectedCallback() {
    super.connectedCallback()
    users++
    if (!bar) {
      bar = document.createElement('ad-nav-bar-portal')
      bar.attachShadow({ mode: 'open' })
      document.body.appendChild(bar)
      // Collapsing HA's sidebar changes its width without a window resize
      const sidebar = haSidebar()
      if (sidebar) {
        sidebarObserver = new ResizeObserver(() => bar?.style.setProperty('--ad-offset', `${sidebarRight()}px`))
        sidebarObserver.observe(sidebar)
      }
    }
    window.addEventListener('location-changed', this.onLocation)
    window.addEventListener('popstate', this.onLocation)
    window.addEventListener('resize', this.onResize)
    document.addEventListener('pointerdown', this.onPointer, true)
    // HA may move an unchanged card into a rebuilt view; nothing re-renders then, so place the rail again
    if (this.hasUpdated) this.paint()
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    window.removeEventListener('location-changed', this.onLocation)
    window.removeEventListener('popstate', this.onLocation)
    window.removeEventListener('resize', this.onResize)
    document.removeEventListener('pointerdown', this.onPointer, true)
    // Defer, so switching views (old card leaves, new one joins) keeps the bar and the room in place
    users--
    setTimeout(() => {
      if (users === 0 && bar) {
        bar.remove()
        bar = undefined
        sidebarObserver?.disconnect()
        sidebarObserver = undefined
        tintHa(undefined)
        pad(undefined, undefined)
        placeFace(undefined, document.body, undefined)
        placePopup(undefined, undefined)
        placeMoreInfo(undefined, undefined)
        placeSpotlight(undefined, undefined)
        placeGoodNight(undefined, undefined)
        placeAnnounce(undefined, undefined)
      }
    }, 0)
  }

  // The bar itself only changes with the config or theme, but the face shows live states
  protected shouldUpdate(changed: Map<string | number | symbol, unknown>) {
    if (face && this.config?.face && changed.has('hass')) face.hass = this.hass
    if (popup && this.config?.popups && changed.has('hass')) popup.hass = this.hass
    if (moreInfo && this.config?.more_info && changed.has('hass')) moreInfo.hass = this.hass
    if (spotlight && this.config?.search && changed.has('hass')) spotlight.hass = this.hass
    if (goodNight && this.config?.good_night && changed.has('hass')) goodNight.hass = this.hass
    if (announce && this.config?.announce && changed.has('hass')) announce.hass = this.hass
    return super.shouldUpdate(changed as never)
  }

  protected willUpdate() {
    super.willUpdate()
    this.setAttribute('pos', this.config?.position ?? 'bottom')
  }

  protected updated() {
    this.paint()
  }

  private paint() {
    if (!bar?.shadowRoot || !this.config) return
    bar.toggleAttribute('dark', this.hasAttribute('dark'))
    bar.toggleAttribute('paper', this.hasAttribute('paper'))
    bar.toggleAttribute('noir', this.hasAttribute('noir'))
    // The bar lives outside the card, so it takes over the card's palette
    for (const name of PALETTE_VARS) {
      const value = this.style.getPropertyValue(name)
      if (value) bar.style.setProperty(name, value)
      else bar.style.removeProperty(name)
    }
    bar.setAttribute('pos', this.config.position ?? 'bottom')
    const dark = this.hasAttribute('dark')
    const color = this.config.ha_colors === false ? undefined : this.config.primary_color
    const tint = color ? haThemeVars(color, dark, this.config.look) : undefined
    // HA's own cards between ours turn to glass as well, whether or not HA's colors follow the accent
    const glass = this.config.glass ? haGlassVars(this.config.primary_color, dark, this.config.look) : undefined
    tintHa(tint || glass ? { ...tint, ...glass } : undefined)
    bar.style.setProperty('--ad-offset', `${sidebarRight()}px`)
    this.padView()
    placeFace(this.config.face, this, this.hass)
    placePopup(this.config, this.hass)
    placeMoreInfo(this.config, this.hass)
    placeSpotlight(this.config, this.hass)
    placeGoodNight(this.config, this.hass)
    placeAnnounce(this.config, this.hass)
    // A bare dashboard URL shows the first view
    const active = currentView() || this.config.items[0]?.path
    const dashboard = location.pathname.split('/')[1]
    const items = this.config.items
    // Side rails only stand at the side from 1024px on; below that every bar runs across
    const phone = window.innerWidth < PHONE && items.length > PHONE_SLOTS
    const shown = phone ? items.slice(0, PHONE_SLOTS - 1) : items
    const rest = phone ? items.slice(PHONE_SLOTS - 1) : []
    if (!phone) moreOpen = false
    const link = (item: NavItem) => html`
      <a href="/${dashboard}/${item.path}" aria-current=${active === item.path ? 'page' : 'false'}
        @click=${(e: Event) => { e.preventDefault(); moreOpen = false; this.navigate(item.path); this.paint() }}>
        <ha-icon icon=${item.icon}></ha-icon>${item.label}
      </a>`
    render(html`
      <style>${tokens.cssText}${barStyles.cssText}</style>
      ${moreOpen ? html`<div class="sheet">${rest.map(link)}</div>` : ''}
      <nav>
        ${shown.map(link)}
        ${rest.length ? html`<a href="#" class="more" role="button" aria-expanded=${moreOpen}
          aria-current=${rest.some(i => i.path === active) ? 'page' : 'false'}
          @click=${(e: Event) => { e.preventDefault(); moreOpen = !moreOpen; this.paint() }}>
          <ha-icon icon="mdi:dots-horizontal"></ha-icon>${t(this.hass, 'more')}
        </a>` : ''}
        ${this.config.search ? html`<button class="search" aria-label=${t(this.hass, 'search.open')} title="${t(this.hass, 'search.open')} (/)"
          @click=${() => { moreOpen = false; this.paint(); spotlight?.show() }}>
          <ha-icon icon="mdi:magnify"></ha-icon>
        </button>` : ''}
      </nav>`, bar.shadowRoot)
  }

  protected render() {
    return html``
  }
}

// Plain host element for the portal; it only needs to exist as a tag.
if (!customElements.get('ad-nav-bar-portal')) customElements.define('ad-nav-bar-portal', class extends HTMLElement {})
