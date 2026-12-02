// The climate page's rooms, by floor: as compact cards side by side, or as a list with one line per room, which
// shows the whole house at a glance. A switch at the top picks the view; each device remembers it.
import { css, html, nothing } from 'lit'
import { repeat } from 'lit/directives/repeat.js'
import { BaseCard, type BaseConfig } from './base'
import { t } from '../i18n'
import { tokens } from '../styles/tokens'

export interface ClimateRoomEntry {
  area: string
  path?: string
  entities: string[]
  schedules?: string[]
  windows?: string[]
}

interface ClimateRoomsConfig extends BaseConfig {
  groups: { title?: string; rooms: ClimateRoomEntry[] }[]
}

type View = 'tiles' | 'list'
const VIEW_KEY = 'ad-climate-view'
const readView = (): View => {
  try { return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'tiles' } catch { return 'tiles' }
}

export class AdClimateRooms extends BaseCard<ClimateRoomsConfig> {
  static properties = { ...BaseCard.properties, view: { state: true } }
  view: View = readView()

  static styles = [tokens, css`
    :host { display: block; }
    .bar { display: flex; justify-content: flex-end; margin: -4px 0 12px; }
    .seg { display: inline-flex; padding: 3px; gap: 2px; border-radius: 12px; background: rgba(var(--ad-on-surface), 0.07); }
    .seg button {
      all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 9px;
      font-size: var(--ad-fs-s); opacity: var(--ad-o2);
    }
    .seg button ha-icon { --mdc-icon-size: 16px; }
    .seg button[aria-pressed=true] { background: rgba(var(--ad-on-surface), 0.14); opacity: 1; font-weight: 600; }
    .seg button:focus-visible { outline: 2px solid rgb(var(--ad-primary)); }
    h2 { margin: 20px 4px 10px; font-size: var(--ad-fs-m); font-weight: 600; opacity: 0.9; }
    h2:first-of-type { margin-top: 0; }
    /* Cards side by side, all as high as the tallest in their row */
    .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px; align-items: stretch; }
    /* The list: one card per floor, a line per room */
    .list { padding: 6px; display: flex; flex-direction: column; }
    .list > ad-climate-room + ad-climate-room { border-top: 1px solid rgba(var(--ad-on-surface), 0.06); }
  `]

  getGridOptions() {
    return { columns: 'full', rows: 'auto' }
  }

  getCardSize() {
    return 12
  }

  /** The rooms watch their own entities; this card only lays them out */
  protected watched() {
    return []
  }

  private setView(view: View) {
    this.view = view
    try { localStorage.setItem(VIEW_KEY, view) } catch { /* private window: for now only */ }
  }

  private room(entry: ClimateRoomEntry, variant: 'card' | 'row') {
    const c = this.config!
    const config = {
      type: 'custom:ad-climate-room', ...entry, variant,
      ...(c.theme ? { theme: c.theme } : {}), ...(c.glass ? { glass: true } : {}),
      ...(c.primary_color ? { primary_color: c.primary_color } : {}), ...(c.access ? { access: c.access } : {}),
    }
    return html`<ad-climate-room .hass=${this.hass} .config=${config}></ad-climate-room>`
  }

  protected render() {
    const groups = this.config!.groups.filter(g => g.rooms.length)
    const list = this.view === 'list'
    const button = (view: View, icon: string, label: string) => html`<button aria-pressed=${this.view === view} @click=${() => this.setView(view)}>
      <ha-icon icon=${icon}></ha-icon><span>${label}</span></button>`
    return html`
      <div class="bar"><div class="seg" role="group" aria-label=${t(this.hass, 'climate.view')}>
        ${button('tiles', 'mdi:view-grid-outline', t(this.hass, 'climate.tiles'))}
        ${button('list', 'mdi:format-list-bulleted', t(this.hass, 'climate.list'))}
      </div></div>
      ${groups.map(g => html`
        ${g.title ? html`<h2>${g.title}</h2>` : nothing}
        ${list
          ? html`<div class="list card">${repeat(g.rooms, r => r.area, r => this.room(r, 'row'))}</div>`
          : html`<div class="tiles">${repeat(g.rooms, r => r.area, r => this.room(r, 'card'))}</div>`}
      `)}`
  }
}
