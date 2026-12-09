// Who was where over the last hours, on the security page beside today's list: a line per room with its motion and
// presence sensors, the stretches someone was there drawn on one shared time axis. The rooms busy now come first,
// with since when; the others by when someone was there last. A tap on a room opens it.
import { css, html, nothing } from 'lit'
import { BaseCard, type BaseConfig } from './base'
import { t } from '../i18n'
import { OCCUPANCY_HOURS, roomOccupancy, type OccupancyRoom, type RoomOccupancy } from '../occupancy'
import { tokens } from '../styles/tokens'

interface OccupancyConfig extends BaseConfig {
  rooms: OccupancyRoom[]
  /** Hours on the timeline, 12 by default */
  hours?: number
}

type Row = { s: string; lu?: number; lc?: number }

/** A label on the time axis every this many hours */
const EVERY = 3

export class AdOccupancy extends BaseCard<OccupancyConfig> {
  static properties = { ...BaseCard.properties, history: { state: true } }
  history?: Record<string, Row[]>

  private from = 0
  private asked = ''
  private reload?: number
  private tick?: number

  static styles = [tokens, css`
    :host { display: block; }
    .card { padding: 14px 16px 12px; }
    .head { display: flex; align-items: baseline; gap: 10px; margin: 0 2px 10px; }
    .head .lbl { font-size: var(--ad-fs-s); opacity: var(--ad-o2); }
    .head .busy { margin-left: auto; font-size: var(--ad-fs-s); font-weight: 600; color: rgb(var(--ad-success)); white-space: nowrap; }
    .rows { display: flex; flex-direction: column; }
    .room, .axis { display: grid; grid-template-columns: minmax(0, 9.5em) 1fr; column-gap: 12px; }
    .room { all: unset; box-sizing: border-box; display: grid; grid-template-columns: minmax(0, 9.5em) 1fr; column-gap: 12px; cursor: pointer; border-radius: 8px; }
    .room[disabled] { cursor: default; }
    .name { display: flex; flex-direction: column; justify-content: center; min-width: 0; padding: 5px 2px; }
    .name b { font-size: var(--ad-fs-s); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .name span { font-size: var(--ad-fs-xs); opacity: var(--ad-o2); white-space: nowrap; font-variant-numeric: tabular-nums; }
    .room.busy .name span { color: rgb(var(--ad-success)); opacity: 1; }
    .room.idle .name { opacity: var(--ad-o2); }
    .room:hover .name b { text-decoration: underline; }
    .room:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
    .line { position: relative; align-self: center; height: 12px; border-radius: 6px; background: rgba(var(--ad-on-surface), 0.06); overflow: hidden; }
    .seg { position: absolute; top: 0; bottom: 0; min-width: 3px; border-radius: 3px; background: rgba(var(--ad-primary), 0.7); }
    .room.busy .seg.open { background: rgb(var(--ad-success)); }
    .hours { position: relative; height: 16px; margin-top: 6px; font-size: var(--ad-fs-xs); opacity: var(--ad-o2); font-variant-numeric: tabular-nums; }
    .hours span { position: absolute; transform: translateX(-50%); white-space: nowrap; }
    .hours span:last-child { transform: translateX(-100%); }
    .empty { padding: 12px 2px; font-size: var(--ad-fs-s); opacity: var(--ad-o2); }
  `]

  getGridOptions() {
    return { columns: 'full', rows: 'auto' }
  }

  protected watched() {
    return this.config!.rooms.flatMap(r => r.sensors)
  }

  connectedCallback() {
    super.connectedCallback()
    // The axis moves on with the clock
    this.tick = window.setInterval(() => this.requestUpdate(), 60_000)
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    window.clearInterval(this.tick)
    window.clearTimeout(this.reload)
  }

  protected updated(changed: Map<string, unknown>) {
    const ids = this.watched()
    const key = ids.join(',')
    if (key !== this.asked) {
      this.asked = key
      void this.load()
      return
    }
    // A sensor that switched: ask the history again in a moment, so the stretch it ended gets its end
    const old = changed.get('hass') as typeof this.hass
    if (old && ids.some(id => old.states[id]?.state !== this.hass!.states[id]?.state)) {
      window.clearTimeout(this.reload)
      this.reload = window.setTimeout(() => void this.load(), 2000)
    }
  }

  private get hours() {
    return Math.max(1, this.config?.hours ?? OCCUPANCY_HOURS)
  }

  private async load() {
    const hass = this.hass
    const ids = this.watched()
    if (!hass?.callWS || !ids.length) return
    const from = Date.now() - this.hours * 3_600_000
    try {
      const history = await hass.callWS<Record<string, Row[]>>({
        type: 'history/history_during_period', start_time: new Date(from).toISOString(), entity_ids: ids,
        minimal_response: true, no_attributes: true, significant_changes_only: false,
      })
      this.from = from
      this.history = history ?? {}
    } catch {
      // Without the history (no access, recorder off) the lines stay empty; the rooms still say who is there now
      this.from = from
      this.history = {}
    }
  }

  private get loc() {
    return this.hass?.locale?.language ?? this.hass?.language ?? 'de'
  }

  private clock(ms: number) {
    return new Date(ms).toLocaleTimeString(this.loc, { hour: '2-digit', minute: '2-digit' })
  }

  /** "12 min", "2 h", "2 h 10 min" */
  private span(ms: number) {
    const min = Math.max(1, Math.round(ms / 60_000))
    if (min < 60) return `${min} min`
    const h = Math.floor(min / 60)
    return min % 60 && h < 10 ? `${h} h ${min % 60} min` : `${h} h`
  }

  private status(r: RoomOccupancy, now: number) {
    const hass = this.hass
    if (r.busy) return r.since !== undefined ? t(hass, 'occ.busy_since', { d: this.span(now - r.since) }) : t(hass, 'occ.busy')
    if (r.last !== undefined) return t(hass, 'occ.last', { d: this.span(now - r.last) })
    return t(hass, 'occ.none', { n: this.hours })
  }

  protected render() {
    const hass = this.hass
    const now = Date.now()
    const from = now - this.hours * 3_600_000
    const rooms = roomOccupancy(this.config!.rooms, this.history ?? {}, this.hass!.states, Math.max(from, this.from || from), now)
    const x = (time: number) => Math.max(0, Math.min(100, ((time - from) / (now - from)) * 100))
    const busy = rooms.filter(r => r.busy).length
    // Every third hour of the clock across the window, none crowding "now"
    const hours: number[] = []
    const first = new Date(from)
    first.setMinutes(0, 0, 0)
    for (let time = first.getTime() + 3_600_000; time < now - 1.2 * 3_600_000; time += 3_600_000) {
      if (new Date(time).getHours() % EVERY === 0) hours.push(time)
    }
    return html`<section class="card" aria-label=${t(hass, 'occ.title', { n: this.hours })}>
      <div class="head">
        <span class="lbl">${t(hass, 'occ.title', { n: this.hours })}</span>
        ${busy ? html`<span class="busy">${t(hass, busy === 1 ? 'occ.rooms_busy_one' : 'occ.rooms_busy', { n: busy })}</span>` : nothing}
      </div>
      <div class="rows">
        ${rooms.map(r => html`
          <button class="room ${r.busy ? 'busy' : r.last === undefined ? 'idle' : ''}" ?disabled=${!r.path} @click=${() => r.path && this.navigate(r.path)}
            aria-label=${`${r.name}: ${this.status(r, now)}`}>
            <div class="name"><b>${r.name}</b><span>${this.status(r, now)}</span></div>
            <div class="line">${r.stretches.map(([s, e]) => html`<span class="seg ${e >= now - 1000 ? 'open' : ''}"
              style=${e >= now - 1000 ? `right:0;width:max(8px, ${x(e) - x(s)}%)` : `left:${x(s)}%;width:${x(e) - x(s)}%`} title=${`${this.clock(s)}–${e >= now - 1000 ? t(hass, 'weather.now') : this.clock(e)}`}></span>`)}</div>
          </button>`)}
        <div class="axis"><div></div><div class="hours">${hours.map(time => html`<span style="left:${x(time)}%">${this.clock(time)}</span>`)}<span style="left:100%">${t(hass, 'weather.now')}</span></div></div>
      </div>
    </section>`
  }
}
