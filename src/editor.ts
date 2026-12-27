// Config editor HA shows for this strategy in edit mode (pencil → "Edit dashboard").
// Only admins can edit dashboards, so only admins reach it. Uses HA's theme variables to fit the dialog.
import type { AnnounceConfig } from './announce'
import { accentPicker } from './cards/look-preview'
import { cardList } from './card-list'
import { LitElement, css, html, nothing, type TemplateResult } from 'lit'
import { keyed } from 'lit/directives/keyed.js'
import { cleanConfig, normalizeConfig } from './config'
import { findSchools } from './school'
import { peopleCalendars } from './calendar'
import { CO2_LIMIT, HUMIDITY_LIMIT, co2Sensors, humiditySensors } from './events'
import { HIDE_LABEL, haAreaOrder, hideOf, isRoomFavorite, orderedFloors, replaceFavorites } from './model'
import { findAppliances } from './appliances'
import { CLOSE_AFTER, actionsFor, cameraFor, findDoorbells } from './popups'
import { installedCards, type MoreInfoRule } from './more-info'
import { entityName } from './presentation'
import { DEFAULT_TV_APPS, TV_APPS } from './tv-apps'
import { isHexColor } from './styles/palette'
import { imagePicker } from './media-picker'
import { SLIDE_INTERVALS, withAlbum } from './album-picker'

/** Minutes into the face until the wall tablet's screen goes dark; 0 never */
const SCREEN_OFF = [0, 5, 10, 15, 30, 60]
import { WEATHER_SENSORS } from './weather'
import type { RoomsPatch } from './editor-rooms'
import { house, houseStyles, type RoomMark } from './editor-house'
import { t, type Key } from './i18n'
import { accessOf, ruleFor } from './access'
import { currentDashboard, dashboardTitle, loadPersonal, personalAllowed, savePersonal, type PersonalSettings } from './personal'
import type { Access, ApplianceConfig, PopupRule, AreaRegistryEntry, FaceConfig, FloorRegistryEntry, FaceStyle, HomeAssistant, LookStyle, NavPosition, OwnCardsPage, PagePath, StatusChip, StrategyConfig, ThemeMode, UserRule } from './types'
import { scrollRow } from './scroll-row'

interface HaUser {
  id: string
  name: string
  system_generated: boolean
  is_active?: boolean
  group_ids?: string[]
}

interface HaLabel {
  label_id: string
  name: string
}

interface Option {
  id: string
  label: string
}

type Tab = 'look' | 'home' | 'pages' | 'house' | 'rooms' | 'users'
const TABS: [Tab, Key][] = [['look', 'ed.look'], ['home', 'ed.home'], ['pages', 'ed.pages_tab'], ['house', 'ed.house'], ['rooms', 'ed.room_pages'], ['users', 'ed.users']]

/** Room roles set in the house drawing, and the config list each one writes */
type Tool = 'hide' | 'outdoor' | 'only'
const TOOL_KEYS: Record<Tool, 'hide_areas' | 'outdoor_areas' | 'areas'> = { hide: 'hide_areas', outdoor: 'outdoor_areas', only: 'areas' }
const TOOL_MARKS: Record<Tool, RoomMark> = { hide: 'hidden', outdoor: 'outdoor', only: 'only' }

const PAGES: PagePath[] = ['lights', 'climate', 'covers', 'security', 'cameras', 'music', 'calendar', 'lists', 'energy', 'maintenance']
const CHIPS: StatusChip[] = ['timers', 'lights', 'openings', 'unlocked', 'heating', 'media', 'gaming', 'battery', 'unavailable', 'presence', 'school',
  'warning', 'waste', 'birthday', 'parcel', 'appliance', 'co2', 'window_heat']
const EVENT_CHIPS: StatusChip[] = ['school', 'warning', 'waste', 'birthday', 'parcel', 'appliance', 'co2', 'window_heat']
const CO2_LIMITS = [1000, 1200, 1500, 2000]
const HUMIDITY_LIMITS = [60, 65, 70, 75, 80]
const DOMAINS = [
  'light', 'climate', 'cover', 'media_player', 'switch', 'fan', 'input_boolean', 'vacuum',
  'lock', 'alarm_control_panel', 'scene', 'script', 'button', 'sensor', 'binary_sensor', 'camera', 'todo', 'weather',
] as const

/** ha-dialog's width at "large" */
const DIALOG_WIDTH = '--ha-dialog-width-lg'

export class AdStrategyEditor extends LitElement {
  static properties = {
    hass: { attribute: false },
    config: { state: true },
    users: { state: true },
    labels: { state: true },
    tab: { state: true },
    activeSec: { state: true },
    tool: { state: true },
    roomArea: { state: true },
    cardsPage: { state: true },
    cardsSlot: { state: true },
    bgPage: { state: true },
    cardsError: { state: true },
    own: { state: true },
    miDraft: { state: true },
  }

  hass?: HomeAssistant
  config: StrategyConfig = { type: 'custom:harmony-strategy' }
  users: HaUser[] = []
  labels: HaLabel[] = []
  tab: Tab = 'look'
  /** The section the index on the left marks: the one at the top of what is in view */
  activeSec = 0
  /** The tab's sections as the render met them, for the index */
  private secs: { icon: string; title: string }[] = []
  /** What a tap on a room does in the house tab */
  tool: Tool = 'hide'
  /** Room being edited on the room pages tab */
  roomArea = ''
  /** Page and place whose own cards are being edited */
  cardsPage: OwnCardsPage = 'home'
  cardsSlot: 'top' | 'bottom' = 'top'
  /** Page whose background picture the Pages tab shows */
  bgPage: PagePath = 'music'
  /** A rule under "tap opens" being added: its device type or entity is still to be picked */
  miDraft?: 'domain' | 'entity'
  cardsError = false
  /** The admin's own settings for this dashboard: where they differ, they apply to the admin instead of what is set here */
  own?: PersonalSettings
  private usersRequested = false

  static styles = [houseStyles, css`
    :host {
      display: block; container-type: inline-size;
      color: var(--primary-text-color, #e5e7eb);
      --ad-accent: var(--primary-color, #6366f1);
      --ad-line: var(--divider-color, rgba(127, 127, 127, 0.25));
    }
    .body { display: flex; flex-direction: column; gap: 16px; }
    .field { display: flex; flex-direction: column; gap: 8px; }
    .album { display: flex; flex-direction: column; gap: 8px; margin-top: 6px; }
    /* Each option is its own block, so long chip lists don't run into the next heading */
    .body > .field + .field, .body > .field + .row, .body > .row + .field,
    .sec > .field + .field, .sec > .field + .row, .sec > .row + .field { border-top: 1px solid var(--ad-line); padding-top: 14px; }
    /* Each tab in blocks of what belongs together, framed like the user rules */
    .sec { border: 1px solid var(--ad-line); border-radius: 14px; padding: 14px 14px 16px; display: flex; flex-direction: column; gap: 14px; }
    .sec h3 { margin: 0; display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 600; }
    .sec h3 ha-icon { --mdc-icon-size: 18px; color: var(--ad-accent); }
    .label { font-size: 14px; font-weight: 600; color: var(--primary-text-color, inherit); }
    .hint { font-size: 12px; color: var(--secondary-text-color, #94a3b8); line-height: 1.4; }
    /* An own setting of the admin's that applies to them instead */
    .own {
      display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin-top: -8px; font-size: 12px; line-height: 1.4;
      color: var(--warning-color, #f59e0b);
    }
    .own .link { all: unset; cursor: pointer; font-weight: 600; color: var(--ad-accent); }
    .own .link:focus-visible { outline: 2px solid var(--ad-accent); outline-offset: 2px; border-radius: 4px; }
    input[type=text], input[type=number], select, textarea {
      font: inherit; color: inherit; background: var(--secondary-background-color, rgba(127, 127, 127, 0.1));
      border: 1px solid var(--ad-line); border-radius: 10px; padding: 9px 12px;
    }
    select option { color: #111; }
    textarea { min-height: 72px; resize: vertical; font-family: var(--code-font-family, monospace); font-size: 12px; }
    textarea.plain, input.plain { font-family: inherit; font-size: 14px; }
    .seg { display: inline-flex; flex-wrap: wrap; border: 1px solid var(--ad-line); border-radius: 10px; overflow: hidden; align-self: flex-start; }
    .seg button { all: unset; cursor: pointer; padding: 7px 14px; font-size: 13px; }
    .seg button + button { border-left: 1px solid var(--ad-line); }
    .seg button[aria-pressed=true] { background: color-mix(in srgb, var(--ad-accent) 18%, transparent); color: var(--ad-accent); font-weight: 500; }
    .chips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .colors { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .swatch {
      all: unset; width: 28px; height: 28px; border-radius: 50%; cursor: pointer; box-sizing: border-box;
      border: 2px solid transparent; box-shadow: inset 0 0 0 2px var(--card-background-color, #fff);
    }
    .swatch[aria-pressed=true] { border-color: var(--primary-text-color, currentColor); }
    .swatch:focus-visible { outline: 2px solid var(--ad-accent); outline-offset: 2px; }
    input[type=color] { width: 36px; height: 30px; padding: 0; border: 1px solid var(--ad-line); border-radius: 8px; background: none; cursor: pointer; }
    .chip {
      all: unset; cursor: pointer; padding: 5px 11px; border-radius: 999px; font-size: 13px;
      border: 1px solid var(--ad-line);
    }
    .chip[aria-pressed=true] {
      border-color: var(--ad-accent); color: var(--ad-accent);
      background: color-mix(in srgb, var(--ad-accent) 14%, transparent);
    }
    .group { font-size: 11px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; opacity: 0.55; width: 100%; margin-top: 6px; }
    .group:first-child { margin-top: 0; }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 14px; cursor: pointer; }
    .switch { all: unset; position: relative; flex: 0 0 auto; width: 36px; height: 20px; border-radius: 10px; background: var(--ad-line); transition: background 0.2s ease; }
    .switch::after {
      content: ''; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%;
      background: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3); transition: transform 0.2s ease;
    }
    .switch[aria-checked=true] { background: var(--ad-accent); }
    .switch[aria-checked=true]::after { transform: translateX(16px); }
    .order { display: flex; flex-direction: column; gap: 2px; }
    .order div { display: flex; align-items: center; gap: 6px; font-size: 13px; padding: 2px 0; }
    .order span { flex: 1; }
    .order .order-floor { font-weight: 600; margin-top: 8px; }
    .order .order-floor:first-child { margin-top: 0; }
    .order .order-room { padding-left: 14px; }
    .icon-btn { all: unset; cursor: pointer; width: 26px; height: 26px; border-radius: 8px; display: grid; place-items: center; opacity: 0.7; }
    .icon-btn:hover { background: var(--secondary-background-color, rgba(127, 127, 127, 0.15)); opacity: 1; }
    .icon-btn[disabled] { opacity: 0.2; pointer-events: none; }
    .rule { border: 1px solid var(--ad-line); border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 12px; }
    .rule-head { display: flex; align-items: center; justify-content: space-between; font-weight: 500; }
    .badge { font-size: 11px; font-weight: 400; opacity: 0.6; margin-left: 6px; }
    .link { all: unset; cursor: pointer; font-size: 12px; color: var(--ad-accent); }
    button:focus-visible, .switch:focus-visible { outline: 2px solid var(--ad-accent); outline-offset: 2px; }
    .tabs { display: flex; gap: 2px; overflow-x: auto; scrollbar-width: none; border-bottom: 1px solid var(--ad-line); margin-bottom: 18px; }
    .tabs::-webkit-scrollbar { display: none; }
    .tab {
      all: unset; cursor: pointer; padding: 10px 12px; margin-bottom: -1px; font-size: 14px; font-weight: 500; white-space: nowrap;
      color: var(--secondary-text-color, #94a3b8); border-bottom: 2px solid transparent;
    }
    .tab:hover { color: var(--primary-text-color, inherit); }
    .tab[aria-selected=true] { color: var(--ad-accent); border-bottom-color: var(--ad-accent); }
    .tab:focus-visible { outline: 2px solid var(--ad-accent); outline-offset: -2px; }
    .tool-hint { min-height: 2.8em; }
    /* The index of the tab's sections, beside them where there is room; narrow editors keep the plain column */
    .index { display: none; }
    @container (min-width: 720px) {
      .layout.indexed { display: grid; grid-template-columns: 190px minmax(0, 1fr); gap: 20px; align-items: start; }
      .index { display: flex; flex-direction: column; gap: 2px; position: sticky; top: 8px; }
    }
    .index-item {
      all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 10px; padding: 7px 10px; border-radius: 10px;
      font-size: 13px; line-height: 1.3; color: var(--secondary-text-color, #94a3b8);
    }
    .index-item ha-icon { --mdc-icon-size: 18px; flex: none; opacity: 0.8; }
    .index-item:hover { color: var(--primary-text-color, inherit); background: color-mix(in srgb, var(--primary-text-color, #fff) 6%, transparent); }
    .index-item[aria-current=true] { color: var(--ad-accent); font-weight: 600; background: color-mix(in srgb, var(--ad-accent) 14%, transparent); }
    .index-item[aria-current=true] ha-icon { opacity: 1; }
    .index-item:focus-visible { outline: 2px solid var(--ad-accent); outline-offset: -2px; }
    .sec { scroll-margin-top: 12px; }
    .sec h3:focus { outline: none; }
    .summary { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; font-size: 13px; }
    .summary > div { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
    .summary b { font-weight: 600; }
    .appliance { display: grid; grid-template-columns: max-content minmax(0, 1fr); align-items: center; gap: 8px 12px; font-size: 13px; padding: 12px 0; border-bottom: 1px solid var(--ad-line); }
    .appliance .link { grid-column: 2; justify-self: end; }
    .sensors { display: grid; grid-template-columns: max-content minmax(0, 1fr); align-items: center; gap: 8px 12px; font-size: 13px; }
  `]

  setConfig(config: StrategyConfig) {
    this.config = normalizeConfig(config)
  }

  connectedCallback() {
    super.connectedCallback()
    // HA loads its entity picker with the first card editor; asking for the tile card's editor pulls it in
    if (!customElements.get('ha-selector')) {
      customElements.whenDefined('ha-selector').then(() => this.requestUpdate())
      const helpers = (window as unknown as { loadCardHelpers?: () => Promise<{ createCardElement(c: object): HTMLElement }> }).loadCardHelpers
      helpers?.().then(h => {
        h.createCardElement({ type: 'tile', entity: 'sun.sun' })
        return customElements.whenDefined('hui-tile-card')
      }).then(() => (customElements.get('hui-tile-card') as unknown as { getConfigElement?: () => Promise<unknown> } | undefined)?.getConfigElement?.())
        .catch(() => undefined)
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    document.removeEventListener('scroll', this.onScroll, { capture: true })
    this.watching = false
    this.widened?.style.removeProperty(DIALOG_WIDTH)
    this.widened = undefined
  }

  /** HA's dialog around the editor, widened for the index beside the sections */
  private widened?: HTMLElement

  /**
   * HA opens the editor in its dialog at "large", 1024 px at most. The index and the sections want more room, so the
   * dialog may grow to 1440 px, within 95 % of the screen as HA keeps it anyway. Only this dialog: the value goes
   * on its element and leaves with the editor.
   */
  private widenDialog() {
    if (this.widened?.isConnected) return
    let node: Node | null = this
    while (node && !(node instanceof HTMLElement && node.localName === 'ha-dialog')) {
      node = node.parentNode ?? (node as ShadowRoot).host ?? null
    }
    if (!(node instanceof HTMLElement)) return
    node.style.setProperty(DIALOG_WIDTH, '1440px')
    this.widened = node
  }

  /**
   * Marks in the index the section being read: the last one whose start has passed the top quarter of the screen.
   * The editor sits in HA's dialog, which scrolls, so any scroll counts.
   */
  private onScroll = () => {
    // A handful of positions per scroll event: cheap enough to read right away
    if (this.jumping || this.secs.length < 3) return
    const line = window.innerHeight * 0.25
    const tops = [...this.renderRoot.querySelectorAll<HTMLElement>('.sec[data-sec]')].map(el => el.getBoundingClientRect().top)
    if (!tops.length) return
    // At the very bottom the last sections can't reach the line; the last one in view is read then
    const last = tops.length - 1
    const atEnd = this.getBoundingClientRect().bottom <= window.innerHeight + 2 && tops[last]! < window.innerHeight
    this.activeSec = atEnd ? last : tops.reduce((found, top, n) => (top <= line ? n : found), 0)
  }

  private watchSections() {
    if (this.watching) return
    this.watching = true
    document.addEventListener('scroll', this.onScroll, { capture: true, passive: true })
  }

  private watching = false

  /** While a tap scrolls to a section, the sections passing by don't take the mark */
  private jumping = false

  private jump(i: number) {
    const el = this.renderRoot.querySelector<HTMLElement>(`.sec[data-sec="${i}"]`)
    if (!el) return
    this.activeSec = i
    this.jumping = true
    el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
    window.setTimeout(() => { this.jumping = false }, 700)
    el.querySelector<HTMLElement>('h3')?.focus({ preventScroll: true })
  }

  protected updated() {
    this.watchSections()
    this.widenDialog()
    // The user list is admin-only; this editor only opens for admins
    if (this.hass?.callWS && !this.usersRequested) {
      this.usersRequested = true
      this.hass.callWS<HaUser[]>({ type: 'config/auth/list' })
        .then(users => { this.users = users.filter(u => !u.system_generated && u.is_active !== false) })
        .catch(() => { this.users = [] })
      // hass carries label ids on entities, devices and areas, but not the label names
      this.hass.callWS<HaLabel[]>({ type: 'config/label_registry/list' })
        .then(labels => { this.labels = labels.filter(l => l.label_id !== HIDE_LABEL) })
        .catch(() => { this.labels = [] })
      void loadPersonal(this.hass, currentDashboard()).then(own => { this.own = own })
    }
  }

  /**
   * Under a setting the admin changed for themself on the settings page: that one applies to them, not this one.
   * Other users' own settings stay unknown here, HA lets each user read only their own.
   */
  private ownNote(keys: (keyof PersonalSettings)[]) {
    const own = this.own
    if (!own || !this.hass || !personalAllowed(ruleFor(this.config.users, this.hass.user))) return nothing
    if (!keys.some(key => own[key] !== undefined)) return nothing
    const reset = async () => {
      const next = { ...own }
      for (const key of keys) delete next[key]
      const value = Object.keys(next).length ? next : null
      await savePersonal(this.hass!, currentDashboard(), value)
      this.own = value ?? undefined
    }
    return html`<div class="own">${this.l('ed.own_note')}
      <button class="link" @click=${reset}>${this.l('ed.own_reset')}</button></div>`
  }

  private l(key: Key, vars: Record<string, string | number> = {}) {
    return t(this.hass, key, vars)
  }

  private change(patch: Partial<StrategyConfig>) {
    this.config = { ...this.config, ...patch }
    this.dispatchEvent(new CustomEvent('config-changed', { detail: { config: cleanConfig(this.config) }, bubbles: true, composed: true }))
  }

  private changeRule(key: string, patch: Partial<UserRule> | null) {
    const users = { ...(this.config.users ?? {}) }
    if (patch === null) delete users[key]
    else users[key] = { ...(users[key] ?? {}), ...patch }
    this.change({ users })
  }

  // Building blocks

  private seg<T extends string>(options: [T, Key][], value: T, onPick: (v: T) => void) {
    return html`<div class="seg" role="group">${options.map(([v, label]) => html`
      <button aria-pressed=${value === v} @click=${() => onPick(v)}>${this.l(label)}</button>`)}</div>`
  }

  /** Face style and wait: off or a style, then how long without a touch */
  private faceFields(face: FaceConfig | false | undefined, onChange: (face: FaceConfig | false | undefined) => void, inherit: boolean) {
    const styles: [FaceStyle, Key][] = [['clock', 'face.clock'], ['analog', 'face.analog'], ['photo', 'face.photo'], ['calendar', 'face.calendar']]
    const value = face === false ? 'off' : face ? face.style ?? 'clock' : inherit ? 'inherit' : 'off'
    const options: [string, Key][] = [...(inherit ? [['inherit', 'ed.face_inherit'] as [string, Key]] : []), ['off', 'ed.face_off'], ...styles]
    const minutes = new Intl.NumberFormat(this.hass?.language, { style: 'unit', unit: 'minute', unitDisplay: 'short' })
    const seconds = new Intl.NumberFormat(this.hass?.language, { style: 'unit', unit: 'second', unitDisplay: 'short' })
    const waits = [0, 30, 60, 120, 300, 600]
    const after = face ? face.after ?? 120 : 120
    return html`${this.seg(options, value, v => onChange(
      v === 'inherit' ? undefined : v === 'off' ? (inherit ? false : undefined) : { ...(face || {}), style: v as FaceStyle }))}
      ${face ? html`<div class="seg" role="group" aria-label=${this.l('ed.face_after')}>${waits.map(w => html`
        <button aria-pressed=${after === w} @click=${() => onChange({ ...face, after: w === 120 ? undefined : w })}>
          ${w === 0 ? this.l('ed.face_now') : w < 60 ? seconds.format(w) : minutes.format(w / 60)}</button>`)}</div>` : nothing}
      ${face && face.style === 'photo' ? this.albumFields(face, onChange) : nothing}
      ${face ? html`<div class="album">
        <span class="label">${this.l('face.screen_off')}</span>
        <div class="seg" role="group" aria-label=${this.l('face.screen_off')}>${SCREEN_OFF.map(m => html`
          <button aria-pressed=${(face.screen_off ?? 0) === m} @click=${() => onChange({ ...face, screen_off: m || undefined })}>
            ${m ? minutes.format(m) : this.l('face.screen_never')}</button>`)}</div>
        <span class="hint">${this.l('face.screen_off_hint')}</span>
      </div>` : nothing}`
  }

  /** The photo face's slideshow: which album, how long each picture stays, shuffled or in order */
  private albumFields(face: FaceConfig, onChange: (face: FaceConfig) => void) {
    const minutes = new Intl.NumberFormat(this.hass?.language, { style: 'unit', unit: 'minute', unitDisplay: 'short' })
    const seconds = new Intl.NumberFormat(this.hass?.language, { style: 'unit', unit: 'second', unitDisplay: 'short' })
    const every = face.interval ?? 30
    return html`<div class="album">
      <span class="label">${this.l('face.album')}</span>
      <ad-album-picker .hass=${this.hass} .value=${face.album}
        @value-changed=${(e: CustomEvent) => { e.stopPropagation(); onChange(withAlbum(face, e.detail.value)) }}></ad-album-picker>
      ${face.album ? html`
        <div class="seg" role="group" aria-label=${this.l('face.interval')}>${SLIDE_INTERVALS.map(s => html`
          <button aria-pressed=${every === s} @click=${() => onChange({ ...face, interval: s === 30 ? undefined : s })}>
            ${s < 60 ? seconds.format(s) : minutes.format(s / 60)}</button>`)}</div>
        ${this.seg<'shuffle' | 'order'>([['shuffle', 'face.shuffle'], ['order', 'face.in_order']], face.shuffle === false ? 'order' : 'shuffle',
          v => onChange({ ...face, shuffle: v === 'order' ? false : undefined }))}` : nothing}
      <span class="hint">${this.l('face.album_hint')}</span>
    </div>`
  }

  private toggle(label: string, checked: boolean, onToggle: (v: boolean) => void) {
    return html`<label class="row" @click=${(e: Event) => { e.preventDefault(); onToggle(!checked) }}>
      <span>${label}</span>
      <button class="switch" role="switch" aria-checked=${checked} aria-label=${label}></button>
    </label>`
  }

  private chips(options: Option[], selected: string[] | undefined, onChange: (v: string[]) => void, groups?: Map<string, Option[]>) {
    const sel = selected ?? []
    const chip = (o: Option) => html`<button class="chip" aria-pressed=${sel.includes(o.id)}
      @click=${() => onChange(sel.includes(o.id) ? sel.filter(x => x !== o.id) : [...sel, o.id])}>${o.label}</button>`
    if (!groups) return html`<div class="chips">${options.map(chip)}</div>`
    return html`<div class="chips">${[...groups].map(([name, items]) => html`
      <span class="group">${name}</span>${items.map(chip)}`)}</div>`
  }

  private colorPicker() {
    const set = (primary_color?: string) => this.change({ primary_color })
    const { buttons, current, fallback } = accentPicker(this.hass!, this.config, set)
    return html`<div class="colors">
      ${buttons}
      <input type="color" .value=${current ?? fallback} aria-label=${this.l('ed.primary')}
        @input=${(e: Event) => set((e.target as HTMLInputElement).value)}>
      ${current ? html`<button class="link" @click=${() => set(undefined)}>${this.l('ed.reset')}</button>` : nothing}
    </div>`
  }

  /** HA's own entity picker when it is loaded, else one entity id per line. */
  private entityPicker(value: string[] | undefined, domains: string[] | undefined, onChange: (v: string[]) => void) {
    if (customElements.get('ha-selector')) {
      return html`<ha-selector .hass=${this.hass} .value=${value ?? []}
        .selector=${{ entity: { multiple: true, ...(domains ? { filter: { domain: domains } } : {}) } }}
        @value-changed=${(e: CustomEvent) => onChange((e.detail.value as string[] | undefined) ?? [])}></ha-selector>`
    }
    return html`<textarea .value=${(value ?? []).join('\n')} placeholder=${this.l('ed.ids_hint')}
      @change=${(e: Event) => onChange((e.target as HTMLTextAreaElement).value.split(/[\s,]+/).filter(Boolean))}></textarea>`
  }

  /** One entity, HA's picker when it is loaded, else its id. */
  private singleEntityPicker(value: string | undefined, domain: string | string[], onChange: (v: string | undefined) => void, deviceClasses?: string[]) {
    if (customElements.get('ha-selector')) {
      const filter = deviceClasses ? deviceClasses.map(device_class => ({ domain, device_class })) : { domain }
      return html`<ha-selector .hass=${this.hass} .value=${value}
        .selector=${{ entity: { filter } }}
        @value-changed=${(e: CustomEvent) => onChange((e.detail.value as string | undefined) || undefined)}></ha-selector>`
    }
    return html`<input type="text" .value=${value ?? ''} placeholder="${[domain].flat()[0]}.…"
      @change=${(e: Event) => onChange((e.target as HTMLInputElement).value.trim() || undefined)}>`
  }

  /** Several areas, HA's picker when it is loaded, else one area id per line. */
  private areasPicker(value: string[] | undefined, onChange: (v: string[]) => void) {
    if (customElements.get('ha-selector')) {
      return html`<ha-selector .hass=${this.hass} .value=${value ?? []} .selector=${{ area: { multiple: true } }}
        @value-changed=${(e: CustomEvent) => onChange((e.detail.value as string[] | undefined) ?? [])}></ha-selector>`
    }
    return html`<textarea .value=${(value ?? []).join('\n')} placeholder="area_id"
      @change=${(e: Event) => onChange((e.target as HTMLTextAreaElement).value.split(/[\s,]+/).filter(Boolean))}></textarea>`
  }

  /** One area, HA's picker when it is loaded, else its id. */
  private areaPicker(value: string | undefined, onChange: (v: string | undefined) => void) {
    if (customElements.get('ha-selector')) {
      return html`<ha-selector .hass=${this.hass} .value=${value} .selector=${{ area: {} }}
        @value-changed=${(e: CustomEvent) => onChange((e.detail.value as string | undefined) || undefined)}></ha-selector>`
    }
    return html`<input type="text" .value=${value ?? ''} placeholder="area_id"
      @change=${(e: Event) => onChange((e.target as HTMLInputElement).value.trim() || undefined)}>`
  }

  /**
   * Appliances found from their devices are listed by name; ones without an operation state of their own
   * (a dryer on a smart plug) are added here with a state, power or on/off entity and, if there is one, its progress.
   */
  private renderAppliances() {
    const c = this.config
    const found = findAppliances(this.hass!, [], hideOf(c)).filter(a => !c.appliances?.some(own => own.status === a.status)).map(a => a.name)
    const list = c.appliances ?? []
    const set = (next: ApplianceConfig[]) => this.change({ appliances: next.length ? next : undefined })
    const update = (i: number, patch: Partial<ApplianceConfig>) => set(list.map((a, j) => j !== i ? a
      : Object.fromEntries(Object.entries({ ...a, ...patch }).filter(([, v]) => v !== undefined && v !== '')) as unknown as ApplianceConfig))
    return this.field('', html`
      ${list.map((a, i) => html`<div class="appliance">
        <span>${this.l('ed.appliance_name')}</span>
        <input type="text" .value=${a.name ?? ''} @change=${(e: Event) => update(i, { name: (e.target as HTMLInputElement).value.trim() || undefined })}>
        <span>${this.l('ed.appliance_status')}</span>
        ${this.singleEntityPicker(a.status || undefined, ['sensor', 'binary_sensor', 'switch'], status => update(i, { status: status ?? '' }))}
        <span>${this.l('ed.appliance_area')}</span>
        ${this.areaPicker(a.area, area => update(i, { area }))}
        <span>${this.l('ed.appliance_progress')}</span>
        ${this.singleEntityPicker(a.progress, 'sensor', progress => update(i, { progress }))}
        <span>${this.l('ed.appliance_remaining')}</span>
        ${this.singleEntityPicker(a.remaining, 'sensor', remaining => update(i, { remaining }))}
        <button class="link" @click=${() => set(list.filter((_, j) => j !== i))}>${this.l('ed.remove')}</button>
      </div>`)}
      <button class="link" @click=${() => set([...list, { status: '' }])}>${this.l('ed.appliance_add')}</button>`,
    found.length ? this.l('ed.appliances_found', { names: found.join(', ') }) : this.l('ed.appliances_none'))
  }

  /**
   * Popups: when a trigger fires, a window with the camera and the door's buttons. Doorbells found in the house are
   * offered as ready rules; camera and buttons stay empty until picked and are found on their own meanwhile.
   */
  private renderPopups() {
    const c = this.config
    const list = c.popups ?? []
    const set = (next: PopupRule[]) => this.change({ popups: next.length ? next : undefined })
    const update = (i: number, patch: Partial<PopupRule>) => set(list.map((rule, j) => j !== i ? rule
      : Object.fromEntries(Object.entries({ ...rule, ...patch }).filter(([k, v]) => k === 'trigger' || (v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)))) as unknown as PopupRule))
    const doorbells = findDoorbells(this.hass!).filter(id => !list.some(rule => rule.trigger === id))
    const name = (id: string) => {
      const device = this.hass!.devices[this.hass!.entities[id]?.device_id ?? '']
      return device?.name_by_user ?? device?.name ?? entityName(this.hass!.states[id], id)
    }
    const auto = (rule: PopupRule) => {
      if (!rule.trigger || (rule.camera && rule.actions?.length)) return nothing
      const ids = [...(rule.camera ? [] : [cameraFor(this.hass!, rule.trigger)]), ...(rule.actions?.length ? [] : actionsFor(this.hass!, rule.trigger))]
        .filter((id): id is string => !!id)
      return html`<span class="hint">${ids.length ? this.l('ed.popup_auto', { ids: ids.join(', ') }) : this.l('ed.popup_auto_none')}</span>`
    }
    return this.field('', html`
      ${list.map((rule, i) => html`<div class="appliance">
        <span>${this.l('ed.popup_trigger')}</span>
        ${this.singleEntityPicker(rule.trigger || undefined, ['binary_sensor', 'event', 'input_boolean'], trigger => update(i, { trigger: trigger ?? '' }))}
        <span>${this.l('ed.popup_camera')}</span>
        ${this.singleEntityPicker(rule.camera, 'camera', camera => update(i, { camera }))}
        <span>${this.l('ed.popup_actions')}</span>
        ${this.entityPicker(rule.actions, ['lock', 'button', 'input_button', 'script', 'switch'], actions => update(i, { actions }))}
        <span></span>${auto(rule)}
        <span>${this.l('ed.popup_title')}</span>
        <input type="text" .value=${rule.title ?? ''} placeholder=${rule.trigger ? name(rule.trigger) : ''}
          @change=${(e: Event) => update(i, { title: (e.target as HTMLInputElement).value.trim() || undefined })}>
        <span>${this.l('ed.popup_close_after')}</span>
        <div class="seg" role="group">${[30, 60, 120, 300].map(n => html`
          <button aria-pressed=${(rule.close_after ?? CLOSE_AFTER) === n} @click=${() => update(i, { close_after: n === CLOSE_AFTER ? undefined : n })}>${n < 60 ? `${n} s` : `${n / 60} min`}</button>`)}</div>
        <button class="link" @click=${() => set(list.filter((_, j) => j !== i))}>${this.l('ed.remove')}</button>
      </div>`)}
      ${doorbells.map(id => html`<button class="link" @click=${() => set([...list, { trigger: id }])}>${this.l('ed.popup_doorbell', { name: name(id) })}</button>`)}
      <button class="link" @click=${() => set([...list, { trigger: '' }])}>${this.l('ed.popup_add')}</button>`,
    this.l('ed.popups_hint'))
  }

  /**
   * What a tap opens in place of HA's dialog, per device type or entity: a card that is installed (from HACS),
   * the dashboard's own player for speakers, or HA's dialog. Options of a card beyond its type stay in the YAML.
   */
  private renderMoreInfo() {
    const rules = this.config.more_info ?? {}
    const entries = Object.entries(rules)
    const set = (next: [string, MoreInfoRule][]) => this.change({ more_info: next.length ? Object.fromEntries(next) : undefined })
    const domains = [...new Set(Object.keys(this.hass!.states).map(id => id.split('.')[0]!))].sort()
    const cards = installedCards()
    const speaker = (key: string) => key.split('.')[0] === 'media_player'
    // A new rule starts with what fits: the player for speakers, else the first installed card
    const first = (key: string): MoreInfoRule => speaker(key) ? 'player' : cards[0] ? { type: cards[0].type } : false
    const add = (key: string | undefined) => {
      this.miDraft = undefined
      if (key && !(key in rules)) set([...entries, [key, first(key)]])
    }
    const value = (rule: MoreInfoRule) => rule === false ? 'ha' : rule === 'player' ? 'player' : rule.type
    const pick = (v: string, old: MoreInfoRule): MoreInfoRule => v === 'ha' ? false : v === 'player' ? 'player'
      : typeof old === 'object' && old.type === v ? old : { type: v }
    const update = (i: number, key: string, rule: MoreInfoRule) => set(entries.map((e, j) => j === i ? [key, rule] : e))
    const domainSelect = (key: string, onChange: (d: string) => void) => html`<select .value=${key}
      @change=${(e: Event) => onChange((e.target as HTMLSelectElement).value)}>
      <option value="" ?selected=${!key} disabled>–</option>
      ${domains.map(d => html`<option value=${d} ?selected=${d === key} ?disabled=${d !== key && d in rules}>${d}</option>`)}
    </select>`
    const row = ([key, rule]: [string, MoreInfoRule], i: number) => {
      const single = key.includes('.')
      const current = value(rule)
      const known = current === 'ha' || current === 'player' || cards.some(c => c.type === current)
      const extra = typeof rule === 'object' && Object.keys(rule).some(k => k !== 'type')
      return html`<div class="appliance">
        <span>${this.l(single ? 'ed.mi_entity' : 'ed.mi_domain')}</span>
        ${single
          ? this.singleEntityPicker(key, domains, id => id && id !== key && !(id in rules) && update(i, id, rule))
          : domainSelect(key, d => update(i, d, rule))}
        <span>${this.l('ed.mi_opens')}</span>
        <select .value=${current} @change=${(e: Event) => update(i, key, pick((e.target as HTMLSelectElement).value, rule))}>
          <option value="ha" ?selected=${current === 'ha'}>${this.l('ed.mi_ha')}</option>
          ${speaker(key) ? html`<option value="player" ?selected=${current === 'player'}>${this.l('ed.mi_player')}</option>` : nothing}
          ${cards.map(c => html`<option value=${c.type} ?selected=${c.type === current}>${c.name}</option>`)}
          ${known ? nothing : html`<option value=${current} selected>${current} (${this.l('ed.mi_missing')})</option>`}
        </select>
        ${extra ? html`<span></span><span class="hint">${this.l('ed.mi_options')}</span>` : nothing}
        <button class="link" @click=${() => set(entries.filter((_, j) => j !== i))}>${this.l('ed.remove')}</button>
      </div>`
    }
    const draft = this.miDraft ? html`<div class="appliance">
      <span>${this.l(this.miDraft === 'entity' ? 'ed.mi_entity' : 'ed.mi_domain')}</span>
      ${this.miDraft === 'entity' ? this.singleEntityPicker(undefined, domains, add) : domainSelect('', add)}
      <button class="link" @click=${() => { this.miDraft = undefined }}>${this.l('ed.remove')}</button>
    </div>` : nothing
    return this.field('', html`
      ${entries.map(row)}
      ${draft}
      ${this.miDraft ? nothing : html`
        <button class="link" @click=${() => { this.miDraft = 'domain' }}>${this.l('ed.mi_add_domain')}</button>
        <button class="link" @click=${() => { this.miDraft = 'entity' }}>${this.l('ed.mi_add_entity')}</button>`}`,
    this.l('ed.mi_hint'))
  }

  /** The announcement settings with one value changed; nothing set still means "on, with the defaults" */
  private announce(change: Partial<AnnounceConfig>): AnnounceConfig | true {
    const current = typeof this.config?.announce === 'object' ? this.config.announce : {}
    const next = Object.fromEntries(Object.entries({ ...current, ...change }).filter(([, v]) => v !== undefined && v !== ''))
    return Object.keys(next).length ? next as AnnounceConfig : true
  }

  /** Without a label when the block's heading already says it */
  /** The good-night settings with one value changed; an empty object goes, as it means the defaults */
  private night(change: Record<string, string | undefined>) {
    const current = this.config?.good_night || {}
    const next = Object.fromEntries(Object.entries({ ...current, ...change }).filter(([, v]) => v !== undefined && v !== ''))
    return Object.keys(next).length ? next : undefined
  }

  /**
   * Whose calendars are whose, for the calendar's "People" view: per person the calendars found by their first name,
   * changeable here. Clearing a person's choice goes back to what is found.
   */
  private calendarPeople(c: StrategyConfig) {
    const hass = this.hass
    if (!hass) return nothing
    const persons = Object.keys(hass.states).filter(id => id.startsWith('person.') && !hass.entities[id]?.labels?.includes(HIDE_LABEL))
    if (!persons.length) return nothing
    const calendars = c.calendars?.length ? c.calendars : Object.keys(hass.states).filter(id => id.startsWith('calendar.'))
    const found = peopleCalendars(hass, persons, calendars, findSchools(hass, hideOf(c)))
    const manual = c.calendar_people ?? {}
    const set = (person: string, list: string[]) => {
      const next = { ...manual }
      if (list.length) next[person] = list
      else delete next[person]
      this.change({ calendar_people: Object.keys(next).length ? next : undefined })
    }
    return html`<div class="field"><span class="label">${this.l('ed.calendar_people')}</span><span class="hint">${this.l('ed.calendar_people_hint')}</span></div>
      ${persons.map(person => {
        const auto = found.find(p => p.person === person)?.calendars ?? []
        const own = manual[person]
        const hint = own ? this.l('ed.calendar_people_own')
          : auto.length ? `${this.l('ed.calendar_people_auto')}: ${auto.map(id => entityName(hass.states[id], id)).join(', ')}` : this.l('ed.calendar_people_none')
        return this.field(entityName(hass.states[person], person), this.entityPicker(own ?? auto, ['calendar'], list => set(person, list)), hint)
      })}`
  }

  private field(label: string, content: TemplateResult, hint?: string) {
    return html`<div class="field">${label ? html`<span class="label">${label}</span>` : nothing}${content}${hint ? html`<span class="hint">${hint}</span>` : nothing}</div>`
  }

  private section(icon: string, title: string, content: unknown) {
    const i = this.secs.push({ icon, title }) - 1
    return html`<section class="sec" data-sec=${i}><h3 tabindex="-1"><ha-icon icon=${icon}></ha-icon>${title}</h3>${content}</section>`
  }

  /** The tab's sections on the left, from three on; a tap scrolls there */
  private index() {
    if (this.secs.length < 3) return nothing
    const active = Math.min(this.activeSec, this.secs.length - 1)
    return html`<nav class="index" aria-label=${this.l('ed.index')}>
      ${this.secs.map((s, i) => html`<button class="index-item" aria-current=${i === active ? 'true' : 'false'} @click=${() => this.jump(i)}>
        <ha-icon icon=${s.icon}></ha-icon><span>${s.title}</span></button>`)}
    </nav>`
  }

  // Data from HA

  /** Known labels, plus selected ones that were deleted in HA meanwhile, so they can be removed. */
  private get labelOptions(): Option[] {
    const known = this.labels.map(l => ({ id: l.label_id, label: l.name })).sort((a, b) => a.label.localeCompare(b.label))
    const gone = (this.config.hide_labels ?? []).filter(id => !this.labels.some(l => l.label_id === id)).map(id => ({ id, label: id }))
    return [...known, ...gone]
  }

  private get orderedAreas(): AreaRegistryEntry[] {
    const order = this.config.area_order ?? []
    const rank = (id: string) => (order.indexOf(id) + 1 || order.length + 1)
    const inHa = haAreaOrder(this.hass!)
    return Object.values(this.hass?.areas ?? {}).sort((a, b) => rank(a.area_id) - rank(b.area_id) || inHa(a.area_id) - inHa(b.area_id))
  }

  private userLabel(key: string) {
    if (key === 'default') return html`${this.l('ed.default_user')}`
    const user = this.users.find(u => u.id === key)
    const admin = user?.group_ids?.includes('system-admin')
    return html`${user?.name ?? key}${admin ? html`<span class="badge">${this.l('ed.admin')}</span>` : nothing}`
  }

  // Sections

  protected render() {
    if (!this.hass) return nothing
    const panels: Record<Tab, () => TemplateResult> = {
      look: () => this.renderLook(), home: () => this.renderHome(), pages: () => this.renderPages(), house: () => this.renderHouse(),
      rooms: () => this.renderRoomPages(), users: () => this.renderUsers(),
    }
    // The panel first: its sections fill the index beside it
    this.secs = []
    const panel = panels[this.tab]()
    const index = this.index()
    return html`<div class="tabs" ${scrollRow()} role="tablist" @keydown=${this.onTabKey}>
        ${TABS.map(([tab, label]) => html`<button class="tab" role="tab" id="tab-${tab}" aria-selected=${this.tab === tab}
          aria-controls="panel" tabindex=${this.tab === tab ? 0 : -1} @click=${() => this.openTab(tab)}>${this.l(label)}</button>`)}
      </div>
      <div class="layout ${index === nothing ? '' : 'indexed'}">
        ${index}
        <div class="body" role="tabpanel" id="panel" aria-labelledby="tab-${this.tab}">${panel}</div>
      </div>`
  }

  /** Another tab starts at its first section */
  private openTab(tab: Tab) {
    this.tab = tab
    this.activeSec = 0
  }

  /** Arrow keys move between tabs, as in any tab list */
  private onTabKey = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    const i = TABS.findIndex(([tab]) => tab === this.tab)
    this.openTab(TABS[(i + step + TABS.length) % TABS.length]![0])
    this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(`#tab-${this.tab}`)?.focus())
  }

  private markLabel = (mark: RoomMark) => this.l(`ed.mark_${mark}` as Key)

  /** What the house tools have set, in words, each with a way to undo it at once */
  private houseSummary() {
    const c = this.config
    const hass = this.hass!
    const rows: [Key, 'areas' | 'floors' | 'hide_areas' | 'outdoor_areas', string[]][] = [
      ['ed.sum_only', 'areas', (c.areas ?? []).map(id => hass.areas[id]?.name ?? id)],
      ['ed.sum_floors', 'floors', (c.floors ?? []).map(id => hass.floors?.[id]?.name ?? id)],
      ['ed.sum_hidden', 'hide_areas', (c.hide_areas ?? []).map(id => hass.areas[id]?.name ?? id)],
      ['ed.sum_outdoor', 'outdoor_areas', (c.outdoor_areas ?? []).map(id => hass.areas[id]?.name ?? id)],
    ]
    const set = rows.filter(([, , names]) => names.length)
    if (!set.length) return html`<span class="hint">${this.l('ed.sum_none')}</span>`
    return html`<div class="summary">${set.map(([label, key, names]) => html`<div>
      <span><b>${this.l(label)}:</b> ${names.join(', ')}</span>
      <button class="link" @click=${() => this.change({ [key]: undefined })}>${this.l('ed.sum_clear')}</button>
    </div>`)}</div>`
  }

  private renderRoomPages() {
    const area = this.hass!.areas[this.roomArea] ? this.roomArea : Object.values(this.hass!.areas).sort((a, b) => a.name.localeCompare(b.name))[0]?.area_id ?? ''
    return html`
      <span class="hint">${this.l('ed.house_pick_hint')}</span>
      ${house({
        hass: this.hass!, outsideLabel: this.l('other_rooms'), markLabel: this.markLabel,
        marks: id => id === area ? ['picked'] : [],
        onRoom: id => (this.roomArea = id),
      })}
      ${area ? this.field(this.hass!.areas[area]!.name, html`<ad-room-settings .hass=${this.hass} .config=${this.config} .area=${area}
        @rooms-changed=${(e: CustomEvent<RoomsPatch>) => this.change(e.detail)}></ad-room-settings>`) : nothing}`
  }

  private renderHome() {
    const c = this.config
    return html`
        ${this.section('mdi:home-outline', this.l('ed.sec_content'), html`
          ${this.field(this.l('favorites'), this.entityPicker(c.favorites?.filter(id => !isRoomFavorite(id)), undefined,
            next => this.change({ favorites: replaceFavorites(c.favorites ?? [], false, next) })), this.l('ed.favorites_hint'))}${this.ownNote(['favorites'])}
          ${this.field(this.l('ed.favorite_rooms'), this.areasPicker(c.favorites?.filter(isRoomFavorite),
            next => this.change({ favorites: replaceFavorites(c.favorites ?? [], true, next) })), this.l('ed.favorite_rooms_hint'))}
          ${this.field(this.l('scenes'), this.entityPicker(c.scenes, ['scene', 'script'], scenes => this.change({ scenes })), this.l('ed.scenes_hint'))}
          ${findSchools(this.hass!).length
            ? this.toggle(this.l('ed.school_home'), c.school_home !== false, on => this.change({ school_home: on ? undefined : false })) : nothing}`)}
        ${this.section('mdi:dots-horizontal-circle-outline', this.l('ed.sec_status'), html`
          ${this.field(this.l('ed.hide_chips'), this.chips(this.chipOptions,
            [...(c.hide_chips ?? []), ...(c.school_chips === false ? ['school' as const] : [])],
            hide_chips => this.change({ hide_chips: hide_chips as StatusChip[], school_chips: undefined })), this.l('ed.hide_chips_hint'))}
          ${co2Sensors(this.hass!, Object.keys(this.hass!.states)).length && !c.hide_chips?.includes('co2') ? this.field(this.l('ed.co2_limit'), html`<div class="seg" role="group">${CO2_LIMITS.map(n => html`
            <button aria-pressed=${(c.co2_limit ?? CO2_LIMIT) === n} @click=${() => this.change({ co2_limit: n === CO2_LIMIT ? undefined : n })}>${n}</button>`)}</div>`) : nothing}
          ${humiditySensors(this.hass!, Object.keys(this.hass!.states)).length && !c.hide_chips?.includes('co2') ? this.field(this.l('ed.humidity_limit'), html`<div class="seg" role="group">${HUMIDITY_LIMITS.map(n => html`
            <button aria-pressed=${(c.humidity_limit ?? HUMIDITY_LIMIT) === n} @click=${() => this.change({ humidity_limit: n === HUMIDITY_LIMIT ? undefined : n })}>${n}</button>`)}</div>`) : nothing}`)}
        ${this.section('mdi:weather-night', this.l('night.title'), html`
          ${this.toggle(this.l('ed.night_on'), c.good_night !== false, on => this.change({ good_night: on ? undefined : false }))}
          ${this.toggle(this.l('ed.leave_on'), c.leave_home !== false, on => this.change({ leave_home: on ? undefined : false }))}
          ${c.good_night === false ? nothing : html`
            ${this.field(this.l('ed.night_scene'), this.singleEntityPicker((c.good_night || undefined)?.scene, ['scene', 'script', 'input_boolean', 'switch'],
              scene => this.change({ good_night: this.night({ scene }) })), this.l('ed.night_scene_hint'))}
            ${this.field(this.l('ed.night_alarm'), this.singleEntityPicker((c.good_night || undefined)?.alarm, 'alarm_control_panel',
              alarm => this.change({ good_night: this.night({ alarm }) })), this.l('ed.night_alarm_hint'))}
            ${this.field(this.l('ed.night_mode'), html`<div class="seg" role="group">${(['auto', 'armed_night', 'armed_home'] as const).map(m => html`
              <button aria-pressed=${((c.good_night || undefined)?.alarm_mode ?? 'auto') === m}
                @click=${() => this.change({ good_night: this.night({ alarm_mode: m === 'auto' ? undefined : m }) })}>${this.l(m === 'auto' ? 'ed.night_mode_auto' : `night.mode_${m}`)}</button>`)}</div>`)}`}`)}
        ${c.hide_domains?.includes('media_player') ? nothing : this.section('mdi:bullhorn-outline', this.l('an.title'), html`
          ${this.toggle(this.l('ed.announce_on'), !!c.announce, on => this.change({ announce: on ? true : undefined }))}
          ${!c.announce ? nothing : html`
            ${this.field(this.l('ed.announce_tts'), this.singleEntityPicker((typeof c.announce === 'object' ? c.announce : undefined)?.tts, 'tts',
              tts => this.change({ announce: this.announce({ tts }) })), this.l('ed.announce_tts_hint'))}
            ${this.field(this.l('ed.announce_speakers'), this.entityPicker((typeof c.announce === 'object' ? c.announce : undefined)?.speakers, ['media_player'],
              speakers => this.change({ announce: this.announce({ speakers: speakers.length ? speakers : undefined }) })), this.l('ed.announce_speakers_hint'))}
            ${this.field(this.l('ed.announce_presets'), html`<textarea class="plain" .value=${((typeof c.announce === 'object' ? c.announce : undefined)?.presets ?? []).join('\n')}
              @change=${(e: Event) => {
                const presets = (e.target as HTMLTextAreaElement).value.split('\n').map(p => p.trim()).filter(Boolean)
                this.change({ announce: this.announce({ presets: presets.length ? presets : undefined }) })
              }}></textarea>`, this.l('ed.announce_presets_hint'))}
            ${this.field(this.l('ed.announce_languages'), html`<input type="text" class="plain" .value=${((typeof c.announce === 'object' ? c.announce : undefined)?.languages ?? []).join(', ')}
              placeholder="en, es, it, fr" @change=${(e: Event) => {
                const languages = (e.target as HTMLInputElement).value.split(/[,\s]+/).map(l => l.trim().toLowerCase()).filter(Boolean)
                this.change({ announce: this.announce({ languages: languages.length ? languages : undefined }) })
              }}>`, this.l('ed.announce_languages_hint'))}
            ${this.field(this.l('ed.announce_ai_task'), this.singleEntityPicker((typeof c.announce === 'object' ? c.announce : undefined)?.ai_task, 'ai_task',
              ai_task => this.change({ announce: this.announce({ ai_task }) })), this.l('ed.announce_ai_task_hint'))}`}`)}
        ${c.hide_domains?.includes('weather') ? nothing : this.section('mdi:weather-partly-cloudy', this.l('ed.weather'), html`
          ${this.field(this.l('ed.weather_entity'), this.singleEntityPicker(c.weather_entity, 'weather', weather_entity => this.change({ weather_entity })), this.l('ed.weather_hint'))}
          ${this.field(this.l('ed.sensors'), html`<div class="sensors">${WEATHER_SENSORS.map(([key, classes]) => html`
            <span>${this.l(`ws.${key}` as Key)}</span>
            ${this.singleEntityPicker(c.weather_sensors?.[key], 'sensor', id => {
              const next = { ...(c.weather_sensors ?? {}), [key]: id }
              if (!id) delete next[key]
              this.change({ weather_sensors: Object.keys(next).length ? next : undefined })
            }, classes)}`)}</div>`, this.l('ed.sensors_hint'))}
          ${this.field(this.l('ed.warnings'), this.entityPicker(c.weather_warnings, ['binary_sensor', 'sensor'], weather_warnings => this.change({ weather_warnings })), this.l('ed.warnings_hint'))}
          ${this.field(this.l('ed.forecast_days'), html`<div class="seg" role="group">${[0, 3, 5, 7].map(n => html`
            <button aria-pressed=${(c.forecast_days ?? 3) === n} @click=${() => this.change({ forecast_days: n })}>${n}</button>`)}</div>`)}`)}
        ${this.section('mdi:lightning-bolt-outline', this.l('energy'), html`
          ${this.field(this.l('ed.house_power'),
            this.singleEntityPicker(c.house_power, 'sensor', house_power => this.change({ house_power }), ['power']), this.l('ed.house_power_hint'))}
          ${this.field(this.l('ed.energy_limits'), html`<div class="sensors">${(['power', 'gas', 'water'] as const).map(key => html`
            <span>${this.l(`ed.limit_${key}`)}</span>
            <input type="number" min="0" step="any" inputmode="decimal" .value=${c.energy_limits?.[key] !== undefined ? String(c.energy_limits[key]) : ''}
              @change=${(e: Event) => {
                const n = Number((e.target as HTMLInputElement).value.replace(',', '.'))
                const next = { ...(c.energy_limits ?? {}), [key]: n }
                if (!(n > 0)) delete next[key]
                this.change({ energy_limits: Object.keys(next).length ? next : undefined })
              }}>`)}</div>`, this.l('ed.energy_limits_hint'))}`)}
        ${this.section('mdi:washing-machine', this.l('appliances'), this.renderAppliances())}`
  }

  /** The pages in the bar, and what the calendar, lists, TV and own cards on them show */
  private renderPages() {
    const c = this.config
    return html`
        ${this.section('mdi:dock-bottom', this.l('ed.sec_which_pages'), this.field(this.l('ed.hide_pages'), this.chips(
          PAGES.map(p => ({ id: p, label: this.l(p) })), c.hide_pages, hide_pages => this.change({ hide_pages: hide_pages as PagePath[] })),
          this.l('ed.hide_pages_hint')))}
        ${this.section('mdi:image-outline', this.l('ed.page_backgrounds'), this.renderPageBackgrounds())}
        ${this.section('mdi:calendar-month-outline', this.l('calendar'), html`
          ${this.field('', this.entityPicker(c.calendars, ['calendar'], calendars => this.change({ calendars })), this.l('ed.calendars_hint'))}
          ${this.toggle(this.l('ed.calendar_edit'), c.calendar_edit !== false, calendar_edit => this.change({ calendar_edit: calendar_edit ? undefined : false }))}
          ${this.calendarPeople(c)}`)}
        ${this.section('mdi:format-list-checks', this.l('lists'), this.field('', this.entityPicker(c.todo_lists, ['todo'], todo_lists => this.change({ todo_lists })), this.l('ed.todos_hint')))}
        ${this.section('mdi:television', this.l('ed.sec_tv'), this.field(this.l('ed.tv_apps'), this.chips(Object.entries(TV_APPS).map(([id, app]) => ({ id, label: app.name })),
          c.tv_apps ?? DEFAULT_TV_APPS, tv_apps => this.change({ tv_apps: tv_apps.length ? tv_apps : undefined })), this.l('ed.tv_apps_hint')))}
        ${this.section('mdi:doorbell-video', this.l('ed.popups'), this.renderPopups())}
        ${this.section('mdi:card-bulleted-outline', this.l('ed.more_info'), this.renderMoreInfo())}
        ${this.section('mdi:code-braces', this.l('ed.page_cards'), this.renderPageCards())}`
  }

  /** A picture of its own behind one of the pages in the bar, instead of the dashboard's */
  private renderPageBackgrounds() {
    const pages = this.config.pages ?? {}
    const set = (background_image?: string) => {
      const { background_image: _, ...rest } = pages[this.bgPage] ?? {}
      const page = background_image ? { ...rest, background_image } : rest
      const next = { ...pages, [this.bgPage]: page }
      if (!Object.keys(page).length) delete next[this.bgPage]
      this.change({ pages: Object.keys(next).length ? next : undefined })
    }
    return this.field('', html`
      <select .value=${this.bgPage} @change=${(e: Event) => (this.bgPage = (e.target as HTMLSelectElement).value as PagePath)}>
        ${PAGES.map(p => html`<option value=${p} ?selected=${p === this.bgPage}>${this.l(p)}${pages[p]?.background_image ? ` (${this.l('ed.has_picture')})` : ''}</option>`)}
      </select>
      ${keyed(this.bgPage, imagePicker(this.hass, pages[this.bgPage]?.background_image, set))}`,
      this.l('ed.page_background_hint'))
  }

  /** Own Lovelace cards at the top or the bottom of Home and the other pages, like a room's own cards */
  private renderPageCards() {
    const pages: OwnCardsPage[] = ['home', ...PAGES]
    const page = this.config.pages?.[this.cardsPage]
    const value = page?.cards?.[this.cardsSlot] ?? []
    const count = (p: OwnCardsPage) => (this.config.pages?.[p]?.cards?.top?.length ?? 0) + (this.config.pages?.[p]?.cards?.bottom?.length ?? 0)
    const set = (raw: unknown) => {
      const list = cardList(raw)
      this.cardsError = !list
      if (!list) return
      const cards = { ...(page?.cards ?? {}), [this.cardsSlot]: list }
      this.change({ pages: { ...(this.config.pages ?? {}), [this.cardsPage]: { ...(page ?? {}), cards } } })
    }
    return this.field('', html`
      <select .value=${this.cardsPage} @change=${(e: Event) => { this.cardsPage = (e.target as HTMLSelectElement).value as OwnCardsPage; this.cardsError = false }}>
        ${pages.map(p => html`<option value=${p} ?selected=${p === this.cardsPage}>${this.l(p)}${count(p) ? ` (${count(p)})` : ''}</option>`)}
      </select>
      ${this.seg<'top' | 'bottom'>([['top', 'ed.page_top'], ['bottom', 'ed.page_bottom']], this.cardsSlot, slot => { this.cardsSlot = slot; this.cardsError = false })}
      ${customElements.get('ha-selector')
        // HA's object selector is its YAML editor; keyed so switching page or place loads those cards
        ? keyed(`${this.cardsPage}/${this.cardsSlot}`, html`<ha-selector .hass=${this.hass} .selector=${{ object: {} }} .value=${value}
            @value-changed=${(e: CustomEvent) => set(e.detail.value)}></ha-selector>`)
        : html`<textarea .value=${value.length ? JSON.stringify(value, null, 2) : ''} placeholder='[{"type": "markdown", "content": "…"}]'
            @change=${(e: Event) => {
              const text = (e.target as HTMLTextAreaElement).value.trim()
              try { set(text ? JSON.parse(text) : []) } catch { this.cardsError = true }
            }}></textarea>`}`,
      this.l(this.cardsError ? 'ed.cards_error' : 'ed.page_cards_hint'))
  }

  private renderLook() {
    const c = this.config
    return html`
        ${this.field(this.l('ed.title'), html`<input type="text" .value=${c.title ?? ''} placeholder=${dashboardTitle(this.hass!) ?? this.l('home')}
          @change=${(e: Event) => this.change({ title: (e.target as HTMLInputElement).value.trim() || undefined })}>`)}
        ${this.section('mdi:palette-outline', this.l('ed.sec_colors'), html`
          <ad-look-preview aria-hidden="true" .hass=${this.hass} .config=${c}></ad-look-preview>
          ${this.field(this.l('ed.theme'), this.seg<ThemeMode>(
            [['auto', 'ed.theme_auto'], ['dark', 'ed.theme_dark'], ['light', 'ed.theme_light']],
            c.theme ?? 'auto', theme => this.change({ theme })))}${this.ownNote(['theme'])}
          ${this.field(this.l('ed.style'), this.seg<LookStyle>(
            [['harmony', 'ed.style_harmony'], ['paper', 'ed.style_paper'], ['noir', 'ed.style_noir']],
            c.look ?? 'harmony', look => this.change({ look })), this.l('ed.style_hint'))}${this.ownNote(['look'])}
          ${this.field(this.l('ed.primary'), this.colorPicker(), this.l('ed.primary_hint'))}${this.ownNote(['primary_color'])}
          ${isHexColor(c.primary_color) ? this.toggle(this.l('ed.ha_colors'), c.ha_colors !== false, ha_colors => this.change({ ha_colors })) : nothing}
          ${this.toggle(this.l('ed.glass'), !!c.glass, glass => this.change({ glass }))}${this.ownNote(['glass'])}
          ${this.toggle(this.l('ed.room_pictures'), c.room_pictures !== false, on => this.change({ room_pictures: on ? undefined : false }))}${this.ownNote(['room_pictures'])}
          ${c.look === 'noir' && c.room_pictures !== false ? html`${this.toggle(this.l('ed.room_cameras'), c.room_cameras !== false, on => this.change({ room_cameras: on ? undefined : false }))}${this.ownNote(['room_cameras'])}` : nothing}
          ${c.room_pictures !== false ? this.toggle(this.l('ed.room_backgrounds'), !!c.room_backgrounds, on => this.change({ room_backgrounds: on || undefined })) : nothing}
          ${!c.background_image?.trim() ? this.toggle(this.l('ed.home_background'), !!c.home_background, on => this.change({ home_background: on || undefined })) : nothing}
          ${!c.background_image?.trim() ? this.toggle(this.l('ed.stock_page_backgrounds'), !!c.page_backgrounds, on => this.change({ page_backgrounds: on || undefined })) : nothing}
          ${this.field(this.l('ed.background'), imagePicker(this.hass, c.background_image, background_image => this.change({ background_image })), this.l('ed.background_hint'))}`)}
        ${this.section('mdi:compass-outline', this.l('ed.sec_nav'), html`
          ${this.field(this.l('ed.nav'), this.seg<NavPosition>(
            [['bottom', 'ed.nav_bottom'], ['top', 'ed.nav_top'], ['left', 'ed.nav_left'], ['right', 'ed.nav_right']],
            c.nav_position ?? 'bottom', nav_position => this.change({ nav_position })))}${this.ownNote(['nav_position'])}
          ${this.toggle(this.l('ed.floor_tabs'), !!c.floor_tabs, floor_tabs => this.change({ floor_tabs }))}${this.ownNote(['floor_tabs', 'floor_start'])}
          ${this.toggle(this.l('ed.page_floors'), c.page_floors !== false, on => this.change({ page_floors: on ? undefined : false }))}${this.ownNote(['page_floors'])}
          ${this.toggle(this.l('ed.search'), c.search !== false, on => this.change({ search: on ? undefined : false }))}`)}
        ${this.section('mdi:clock-outline', this.l('ed.face'), html`
          ${this.field('', this.faceFields(c.face, face => this.change({ face: face || undefined }), false), this.l('ed.face_hint'))}${this.ownNote(['face'])}`)}`
  }

  private renderHouse() {
    const c = this.config
    // The rooms by floor, as the dashboard shows them: a room moves within its floor, a floor as a whole
    const ordered = this.orderedAreas
    const groups: { floor?: FloorRegistryEntry; areas: AreaRegistryEntry[] }[] = [
      ...orderedFloors(this.hass!, c.floor_order).map(floor => ({ floor, areas: ordered.filter(a => a.floor_id === floor.floor_id) })),
      { areas: ordered.filter(a => !a.floor_id || !this.hass!.floors?.[a.floor_id]) },
    ].filter(g => g.areas.length)
    const swap = <T>(list: T[], index: number, by: number) => {
      const next = [...list]
      const [item] = next.splice(index, 1)
      next.splice(index + by, 0, item!)
      return next
    }
    const moveRoom = (g: number, index: number, by: number) => this.change({
      area_order: groups.flatMap((group, i) => (i === g ? swap(group.areas, index, by) : group.areas).map(a => a.area_id)),
    })
    const floorIds = groups.flatMap(g => (g.floor ? [g.floor.floor_id] : []))
    const moveFloor = (index: number, by: number) => this.change({ floor_order: swap(floorIds, index, by) })
    const headings = groups.length > 1 || !!groups[0]?.floor
    const key = TOOL_KEYS[this.tool]
    const toggleIn = (list: string[] | undefined, id: string) => (list ?? []).includes(id) ? (list ?? []).filter(x => x !== id) : [...(list ?? []), id]
    const faded = (id: string) => !!(c.areas?.length && !c.areas.includes(id))
      || !!(c.floors?.length && !c.floors.includes(this.hass!.areas[id]?.floor_id ?? ''))
    const marks = (id: string): RoomMark[] => [
      ...(c.areas?.includes(id) ? ['only' as const] : []),
      ...(c.hide_areas?.includes(id) ? ['hidden' as const] : []),
      ...(c.outdoor_areas?.includes(id) ? ['outdoor' as const] : []),
    ]
    return html`
        ${this.section('mdi:floor-plan', this.l('rooms'), this.field(this.l('ed.tool'), html`${this.seg<Tool>(
          [['hide', 'ed.tool_hide'], ['outdoor', 'ed.tool_outdoor'], ['only', 'ed.tool_only']], this.tool, tool => (this.tool = tool))}
          <span class="hint tool-hint">${this.l(`ed.tool_${this.tool}_hint` as Key)}</span>
          ${house({
            hass: this.hass!, outsideLabel: this.l('other_rooms'), markLabel: this.markLabel, marks, floorOrder: c.floor_order,
            active: TOOL_MARKS[this.tool], faded,
            onRoom: id => this.change({ [key]: toggleIn(c[key], id) }),
            // Storeys narrow the dashboard to whole floors, whatever tool is active
            onFloor: id => this.change({ floors: toggleIn(c.floors, id) }),
            floorPressed: id => !!c.floors?.includes(id),
          })}
          ${this.houseSummary()}`))}
        ${this.section('mdi:eye-off-outline', this.l('ed.sec_hide'), html`
          ${this.field(this.l('ed.hide_domains'), this.chips(
            DOMAINS.map(d => ({ id: d, label: this.l(`dom.${d}`) })), c.hide_domains, hide_domains => this.change({ hide_domains })))}
          ${this.labelOptions.length ? this.field(this.l('ed.hide_labels'), this.chips(
            this.labelOptions, c.hide_labels, hide_labels => this.change({ hide_labels })), this.l('ed.hide_labels_hint')) : nothing}`)}
        ${this.section('mdi:sort', this.l(headings ? 'ed.order_floors' : 'ed.order'), this.field('', html`<div class="order">
          ${groups.map((group, g) => {
            const f = group.floor ? floorIds.indexOf(group.floor.floor_id) : -1
            return html`
            ${headings ? html`<div class="order-floor">
              <span>${group.floor?.name ?? this.l('other_rooms')}</span>
              ${group.floor ? html`
                <button class="icon-btn" aria-label="${group.floor.name} ↑" ?disabled=${f === 0} @click=${() => moveFloor(f, -1)}>↑</button>
                <button class="icon-btn" aria-label="${group.floor.name} ↓" ?disabled=${f === floorIds.length - 1} @click=${() => moveFloor(f, 1)}>↓</button>` : nothing}
            </div>` : nothing}
            ${group.areas.map((area, i) => html`<div class=${headings ? 'order-room' : ''}>
              <span>${area.name}</span>
              <button class="icon-btn" aria-label="${area.name} ↑" ?disabled=${i === 0} @click=${() => moveRoom(g, i, -1)}>↑</button>
              <button class="icon-btn" aria-label="${area.name} ↓" ?disabled=${i === group.areas.length - 1} @click=${() => moveRoom(g, i, 1)}>↓</button>
            </div>`)}`
          })}
          ${c.area_order?.length || c.floor_order?.length
            ? html`<button class="link" @click=${() => this.change({ area_order: undefined, floor_order: undefined })}>${this.l('ed.reset')}</button>` : nothing}
        </div>`, headings ? this.l('ed.order_hint') : undefined))}`
  }

  /** The status chips by the name they carry; the lessons chip only with pupils in the house */
  private get chipOptions() {
    const school = findSchools(this.hass!).length > 0
    return CHIPS.filter(k => k !== 'school' || school)
      .map(k => ({ id: k, label: this.l(EVENT_CHIPS.includes(k) ? `ed.chip_${k as 'school'}` : `status.${k as 'lights'}`) }))
  }

  private renderUsers() {
    const rules = Object.entries(this.config.users ?? {})
    const free = [
      ...this.users.filter(u => !this.config.users?.[u.id]).map(u => ({ id: u.id, label: u.name })),
      ...(this.config.users?.default ? [] : [{ id: 'default', label: this.l('ed.default_user') }]),
    ]
    return html`
        <span class="hint">${this.l('ed.users_hint')}</span>
        ${rules.map(([key, rule]) => this.renderRule(key, rule))}
        ${free.length ? html`<select @change=${(e: Event) => {
          const select = e.target as HTMLSelectElement
          if (select.value) this.changeRule(select.value, {})
          select.value = ''
        }}>
          <option value="">${this.l('ed.add_user')}</option>
          ${free.map(o => html`<option value=${o.id}>${o.label}</option>`)}
        </select>` : nothing}`
  }

  private renderRule(key: string, rule: UserRule) {
    return html`<div class="rule">
      <div class="rule-head">
        <span>${this.userLabel(key)}</span>
        <button class="link" @click=${() => this.changeRule(key, null)}>${this.l('ed.remove')}</button>
      </div>
      ${this.field(this.l('ed.access'), this.seg<Access>(
        [['full', 'ed.access_full'], ['no_critical', 'ed.access_no_critical'], ['read_only', 'ed.access_read_only']],
        accessOf(rule), access => this.changeRule(key, { access })), this.l('ed.access_hint'))}
      ${this.field(this.l('ed.hide_pages'), this.chips(
        PAGES.map(p => ({ id: p, label: this.l(p) })),
        rule.hide_pages, hide_pages => this.changeRule(key, { hide_pages: hide_pages as PagePath[] })))}
      ${this.field(this.l('ed.hide_chips'), this.chips(this.chipOptions,
        rule.hide_chips, hide_chips => this.changeRule(key, { hide_chips: hide_chips as StatusChip[] })))}
      ${this.field(this.l('ed.face'), this.faceFields(rule.face, face => this.changeRule(key, { face }), true))}
      ${this.toggle(this.l('ed.settings_allowed'), rule.settings !== false, on => this.changeRule(key, { settings: on ? undefined : false }))}
      <span class="hint">${this.l('ed.settings_allowed_hint')}</span>
      ${this.field(this.l('ed.rule_rooms'), house({
        hass: this.hass!, outsideLabel: this.l('other_rooms'), markLabel: this.markLabel, floorOrder: this.config.floor_order,
        marks: id => rule.areas?.includes(id) ? ['only'] : [],
        onRoom: id => this.changeRule(key, { areas: rule.areas?.includes(id) ? rule.areas.filter(x => x !== id) : [...(rule.areas ?? []), id] }),
        onFloor: id => this.changeRule(key, { floors: rule.floors?.includes(id) ? rule.floors.filter(x => x !== id) : [...(rule.floors ?? []), id] }),
        floorPressed: id => !!rule.floors?.includes(id),
      }), this.l('ed.rule_rooms_hint'))}
    </div>`
  }
}
