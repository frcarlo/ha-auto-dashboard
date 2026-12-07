// A long page of rooms with an index beside it: the floors and their rooms on the left, staying in view while the
// rooms scroll, each with what matters at a glance (the watts it draws, how much is open). A tap jumps to the room.
// On a narrow screen the index becomes a row of chips above the rooms. The rooms' cards are the dashboard's own
// (power, history, headings, tiles), laid out on the same grid HA's sections use. Cards a room keeps folded (the
// history graphs on the energy page) open with a button and are only made then, so a long page stays light.
import { css, html, nothing, type PropertyValues } from 'lit'
import { repeat } from 'lit/directives/repeat.js'
import { BaseCard, type BaseConfig } from './base'
import { formatWatts } from './house-info'
import { t, type Key } from '../i18n'
import { powerW } from '../model'
import { domainOf, isActive, isUnavailable } from '../presentation'
import { tokens } from '../styles/tokens'
import type { HassEntity, NavPosition } from '../types'

type Card = Record<string, unknown> & { type: string }

export interface IndexRoom {
  /** The area id; also the anchor the index jumps to */
  id: string
  name: string
  icon?: string
  /** What the index counts for the room: power sensors, or openings and locks */
  badge?: string[]
  cards: Card[]
  /** Cards behind a button, made when it opens */
  fold?: Card[]
}

export interface RoomIndexConfig extends BaseConfig {
  groups: { title?: string; rooms: IndexRoom[] }[]
  /**
   * power: the room's watts; open: how many windows, doors and gates are open and locks unlocked, as a warning;
   * on: how many are on (lights) or open (covers), plainly, named by `count_label`
   */
  badge: 'power' | 'open' | 'on'
  /** For badge on: n_on (default) or n_open */
  count_label?: 'n_on' | 'n_open'
  /** The button that opens a room's folded cards */
  fold_label?: Key
  /** Where the nav bar sits, so the index stays below a bar at the top */
  nav_position?: NavPosition
}

type Child = HTMLElement & { hass?: unknown; setConfig?(config: object): void; getGridOptions?(): { columns?: number | 'full'; rows?: number | 'auto' } }

/** From this width the index stands beside the rooms */
const WIDE = 760
/** Width of the index column and the gap to the rooms */
const INDEX_W = 210
const GAP = 20
/** HA's section column (320 px) and its gaps: how many fit decides the grid, as in a sections view */
const COLUMN = 320
const ROW = 56
const ROW_GAP = 8

const FOLD_KEY = 'ad-index-open'
const readOpen = (): Set<string> => {
  try { return new Set(JSON.parse(localStorage.getItem(FOLD_KEY) ?? '[]') as string[]) } catch { return new Set() }
}

/** Open counts like the page header: a lock when it isn't locked, anything else when it is active */
const isOpen = (e: HassEntity) => domainOf(e.entity_id) === 'lock' ? e.state !== 'locked' && !isUnavailable(e) : isActive(e)

export class AdRoomIndex extends BaseCard<RoomIndexConfig> {
  static properties = { ...BaseCard.properties, wide: { state: true }, span: { state: true }, current: { state: true }, opened: { state: true } }
  wide = false
  /** Section columns the rooms' grid spans, from its width */
  span = 1
  current?: string
  opened = readOpen()

  private made = new Map<string, Child>()
  private resize?: ResizeObserver
  private seen?: IntersectionObserver
  private visible = new Set<string>()
  /** The room jumped to stays marked, also at the page's end where it can't reach the top, until the user scrolls */
  private jumped?: string
  private release = () => { this.jumped = undefined }

  static styles = [tokens, css`
    :host { display: block; --top: calc(var(--header-height, 56px) + env(safe-area-inset-top) + 12px); }
    :host([nav=top]) { --top: calc(var(--header-height, 56px) + env(safe-area-inset-top) + 84px); }
    button { all: unset; box-sizing: border-box; cursor: pointer; }
    button:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
    .page { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; align-items: start; }
    :host([wide]) .page { grid-template-columns: ${INDEX_W}px minmax(0, 1fr); gap: ${GAP}px; }

    /* Beside the rooms: a column that stays in view and scrolls on its own when it is longer than the screen */
    .index {
      position: sticky; top: var(--top); z-index: 2; height: auto; display: flex; flex-direction: column; gap: 1px; padding: 8px;
      max-height: calc(100vh - var(--top) - 96px); overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin;
    }
    .floor { margin: 10px 10px 4px; font-size: var(--ad-fs-xs); font-weight: 600; opacity: var(--ad-o2); }
    .floor:first-child { margin-top: 2px; }
    .item {
      display: flex; align-items: center; gap: 10px; padding: 7px 10px; border-radius: 10px; font-size: var(--ad-fs-s);
      transition: background 0.15s ease;
    }
    .item ha-icon { --mdc-icon-size: 18px; flex: none; opacity: var(--ad-o2); }
    .item .name { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; opacity: 0.85; }
    .item .badge { flex: none; font-variant-numeric: tabular-nums; font-size: var(--ad-fs-xs); opacity: var(--ad-o2); }
    .item .badge.quiet { opacity: 0.35; }
    .item .badge.alert { opacity: 1; color: rgb(var(--ad-warning)); font-weight: 600; }
    .item .badge.on { opacity: 1; color: rgb(var(--ad-warning)); }
    .item:hover { background: rgba(var(--ad-on-surface), 0.06); }
    .item[aria-current=true] { background: rgba(var(--ad-primary), 0.16); }
    .item[aria-current=true] .name { opacity: 1; font-weight: 600; }
    .item[aria-current=true] ha-icon { opacity: 1; color: rgb(var(--ad-primary)); }

    /* Narrow: the rooms as chips in a row above them, staying in view too */
    :host(:not([wide])) .index {
      flex-direction: row; align-items: center; gap: 6px; padding: 6px; max-height: none; overflow-x: auto; overflow-y: hidden;
      scrollbar-width: none; border-radius: var(--ad-pill, 999px);
    }
    :host(:not([wide])) .index::-webkit-scrollbar { display: none; }
    :host(:not([wide])) .floor { display: none; }
    :host(:not([wide])) .item { flex: none; padding: 6px 12px; border-radius: var(--ad-pill, 999px); background: rgba(var(--ad-on-surface), 0.07); }
    :host(:not([wide])) .item ha-icon { display: none; }
    :host(:not([wide])) .item[aria-current=true] { background: rgb(var(--ad-primary)); color: rgb(var(--ad-on-primary)); }
    :host(:not([wide])) .item[aria-current=true] .badge { color: inherit; opacity: 0.8; }

    h2 { margin: 24px 4px 10px; font-size: var(--ad-fs-m); font-weight: 600; opacity: 0.9; }
    .rooms > h2:first-child { margin-top: 0; }
    .room { scroll-margin-top: var(--top); margin-bottom: 20px; }
    :host(:not([wide])) .room { scroll-margin-top: calc(var(--top) + 52px); }
    .grid { display: grid; gap: ${ROW_GAP}px; align-items: start; }
    .grid > div { min-width: 0; }
    .fold {
      grid-column: 1 / -1; display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-radius: 12px; justify-self: start;
      font-size: var(--ad-fs-s); opacity: var(--ad-o2); transition: background 0.15s ease, opacity 0.15s ease;
    }
    .fold ha-icon { --mdc-icon-size: 18px; transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1); }
    .fold:hover { opacity: 1; background: rgba(var(--ad-on-surface), 0.06); }
    .fold[aria-expanded=true] ha-icon { transform: rotate(180deg); }
    @media (prefers-reduced-motion: reduce) { .fold ha-icon, .item { transition: none; } }
  `]

  setConfig(config: RoomIndexConfig) {
    // A new layout from the strategy makes the rooms' cards anew
    if (config !== this.config) this.made.clear()
    super.setConfig(config)
  }

  getGridOptions() {
    return { columns: 'full', rows: 'auto' }
  }

  getCardSize() {
    return 12
  }

  /** The badges in the index */
  protected watched() {
    return this.config?.groups.flatMap(g => g.rooms.flatMap(r => r.badge ?? [])) ?? []
  }

  protected shouldUpdate(changed: PropertyValues<this>) {
    // The rooms' cards decide themselves whether a new state concerns them
    if (changed.has('hass')) for (const el of this.made.values()) el.hass = this.hass
    return super.shouldUpdate(changed)
  }

  connectedCallback() {
    super.connectedCallback()
    this.resize = new ResizeObserver(([entry]) => {
      const width = entry?.contentRect.width ?? 0
      if (!width) return
      const wide = width >= WIDE
      const rooms = wide ? width - INDEX_W - GAP : width
      this.wide = wide
      this.span = Math.max(1, Math.floor((rooms + ROW_GAP) / (COLUMN + ROW_GAP)))
    })
    this.resize.observe(this)
    for (const type of ['wheel', 'touchmove', 'keydown']) window.addEventListener(type, this.release, { passive: true })
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    this.resize?.disconnect()
    for (const type of ['wheel', 'touchmove', 'keydown']) window.removeEventListener(type, this.release)
    this.seen?.disconnect()
    this.seen = undefined
  }

  protected willUpdate() {
    super.willUpdate()
    this.toggleAttribute('wide', this.wide)
    const nav = this.config?.nav_position
    if (nav) this.setAttribute('nav', nav)
  }

  protected updated() {
    // The room in view is the first one past the index's top edge
    if (!this.seen) {
      const top = parseFloat(getComputedStyle(this).getPropertyValue('--top')) || 80
      this.seen = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const id = (entry.target as HTMLElement).dataset.room!
        if (entry.isIntersecting) this.visible.add(id)
        else this.visible.delete(id)
      }
        const first = this.rooms().find(r => this.visible.has(r.id))
        if (first && !this.jumped) this.current = first.id
      }, { rootMargin: `-${Math.round(top)}px 0px -55% 0px` })
    }
    // Observing a room twice does nothing; rooms of a new layout join
    this.renderRoot.querySelectorAll<HTMLElement>('.room').forEach(el => this.seen!.observe(el))
  }

  private rooms() {
    return this.config!.groups.flatMap(g => g.rooms)
  }

  private jump(id: string) {
    const el = this.renderRoot.querySelector<HTMLElement>(`.room[data-room="${CSS.escape(id)}"]`)
    if (!el) return
    this.current = id
    this.jumped = id
    el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
    // The chip of the room stays in view in the row
    this.renderRoot.querySelector(`.item[data-room="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  private toggleFold(id: string) {
    const opened = new Set(this.opened)
    if (opened.has(id)) opened.delete(id)
    else opened.add(id)
    this.opened = opened
    try { localStorage.setItem(FOLD_KEY, JSON.stringify([...opened])) } catch { /* private window: for now only */ }
  }

  private badge(room: IndexRoom) {
    const hass = this.hass!
    const entities = (room.badge ?? []).map(id => hass.states[id]).filter((e): e is HassEntity => !!e)
    if (!entities.length) return nothing
    if (this.config!.badge === 'power') {
      const watts = entities.reduce((sum, e) => sum + (powerW(e) ?? 0), 0)
      const { value, unit } = formatWatts(watts, hass.locale?.language ?? hass.language)
      return html`<span class="badge ${watts < 1 ? 'quiet' : ''}">${value} ${unit}</span>`
    }
    if (this.config!.badge === 'on') {
      const on = entities.filter(e => isActive(e)).length
      return on ? html`<span class="badge on">${t(hass, this.config!.count_label ?? 'n_on', { n: on })}</span>` : nothing
    }
    const open = entities.filter(isOpen).length
    return open ? html`<span class="badge alert">${t(hass, 'n_open', { n: open })}</span>` : nothing
  }

  /** A room's card, made once and kept while the layout stays */
  private child(key: string, conf: Card): Child | undefined {
    let el = this.made.get(key)
    if (!el) {
      if (!conf.type.startsWith('custom:ad-')) return undefined
      el = document.createElement(conf.type.slice('custom:'.length)) as Child
      el.setConfig?.(conf)
      this.made.set(key, el)
    }
    el.hass = this.hass
    return el
  }

  /** Like HA's grid section: a card spans the columns and rows it asks for */
  private cell(key: string, conf: Card) {
    const el = this.child(key, conf)
    if (!el) return nothing
    const cols = 12 * this.span
    const options = el.getGridOptions?.() ?? {}
    const span = options.columns === 'full' || options.columns === undefined ? cols : Math.min(cols, Number(options.columns))
    const rows = typeof options.rows === 'number' ? options.rows : undefined
    const style = `grid-column: span ${span};${rows ? ` height: ${rows * ROW + (rows - 1) * ROW_GAP}px;` : ''}`
    return html`<div style=${style}>${el}</div>`
  }

  private renderRoom(room: IndexRoom) {
    const open = this.opened.has(room.id)
    const label = t(this.hass, this.config!.fold_label ?? 'index.more')
    return html`<section class="room" data-room=${room.id} aria-label=${room.name}>
      <div class="grid" style="grid-template-columns: repeat(${12 * this.span}, minmax(0, 1fr))">
        ${room.cards.map((c, i) => this.cell(`${room.id}/${i}`, c))}
        ${room.fold?.length ? html`
          <button class="fold" aria-expanded=${open} @click=${() => this.toggleFold(room.id)}>
            <ha-icon icon="mdi:chevron-down"></ha-icon><span>${label}</span>
          </button>
          ${open ? room.fold.map((c, i) => this.cell(`${room.id}/fold/${i}`, c)) : nothing}` : nothing}
      </div>
    </section>`
  }

  protected render() {
    const groups = this.config!.groups.filter(g => g.rooms.length)
    const current = this.current ?? groups[0]?.rooms[0]?.id
    return html`<div class="page">
      <nav class="index card" aria-label=${t(this.hass, 'index.label')}>
        ${groups.map(g => html`
          ${g.title && groups.length > 1 ? html`<div class="floor">${g.title}</div>` : nothing}
          ${repeat(g.rooms, r => r.id, r => html`<button class="item" data-room=${r.id} aria-current=${r.id === current}
            @click=${() => this.jump(r.id)}>
            <ha-icon icon=${r.icon ?? 'mdi:door'}></ha-icon><span class="name">${r.name}</span>${this.badge(r)}
          </button>`)}`)}
      </nav>
      <div class="rooms">
        ${groups.map(g => html`
          ${g.title && groups.length > 1 ? html`<h2>${g.title}</h2>` : nothing}
          ${repeat(g.rooms, r => r.id, r => this.renderRoom(r))}`)}
      </div>
    </div>`
  }
}
