// The climate page's rooms, by floor: as compact cards side by side, or as a list with one line per room, which
// shows the whole house at a glance. A switch at the top picks the view; each device remembers it. Above the rooms,
// the house: its average indoors, every room on one scale against a comfortable band, the coldest and the warmest
// room and the rooms that stay below their target. Beneath it the last day of every room on one chart.
import { css, html, nothing } from 'lit'
import { repeat } from 'lit/directives/repeat.js'
import { BaseCard, type BaseConfig } from './base'
import { t } from '../i18n'
import { climateOverview, scaleOf, type ClimateOverview, type OverviewRoom } from '../climate-overview'
import { tokens } from '../styles/tokens'

export interface ClimateRoomEntry {
  area: string
  path?: string
  entities: string[]
  schedules?: string[]
  /** The Preset Heating Schedule zone of the room's thermostats */
  zone?: string
  windows?: string[]
  /** A garden or terrace: on the page, but not in the house's average */
  outdoor?: boolean
}

interface ClimateRoomsConfig extends BaseConfig {
  groups: { title?: string; rooms: ClimateRoomEntry[] }[]
  /** The house above the rooms (default true) */
  overview?: boolean
  /** The last day of every room beneath the house (default true) */
  trend?: boolean
}

/** Dots closer than this (in % of the scale) stack instead of covering each other */
const CLOSE = 3.5
/** A °C or °F value shows with a bare degree sign */
const degree = (unit: string) => (/^°[CF]$/.test(unit) ? '°' : unit)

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

    /* The house: the average on the left, what stands out on the right, the scale across the whole width beneath */
    .house { padding: 16px 18px 14px; margin-bottom: 16px; container-type: inline-size; }
    .trend { margin: -4px 0 16px; }
    .top { display: flex; align-items: flex-end; gap: 12px 28px; flex-wrap: wrap; }
    .avg { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .avg .lbl { font-size: var(--ad-fs-s); opacity: var(--ad-o2); }
    .avg .now { display: flex; align-items: baseline; gap: 14px; }
    .avg .big { font-size: var(--ad-fs-2xl); font-weight: 300; line-height: 1; font-variant-numeric: tabular-nums; letter-spacing: -0.02em; }
    .avg .big small { font-size: 0.55em; vertical-align: top; margin-left: 1px; opacity: var(--ad-o2); }
    .avg .hum { display: inline-flex; align-items: center; gap: 2px; font-size: var(--ad-fs-m); opacity: var(--ad-o2); font-variant-numeric: tabular-nums; }
    .avg .hum ha-icon { --mdc-icon-size: 18px; }
    .facts { display: flex; flex-wrap: wrap; gap: 8px; margin-left: auto; }
    .fact {
      all: unset; box-sizing: border-box; display: flex; flex-direction: column; gap: 1px; padding: 7px 12px 8px; border-radius: 12px;
      background: rgba(var(--ad-on-surface), 0.05); min-width: 0; cursor: pointer;
    }
    .fact[disabled] { cursor: default; }
    .fact:not([disabled]):hover { background: rgba(var(--ad-on-surface), 0.09); }
    .fact:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
    .fact .k { display: inline-flex; align-items: center; gap: 4px; font-size: var(--ad-fs-xs); opacity: var(--ad-o2); white-space: nowrap; }
    .fact .k ha-icon { --mdc-icon-size: 14px; }
    .fact .v { display: flex; align-items: baseline; gap: 6px; font-size: var(--ad-fs-s); white-space: nowrap; }
    .fact .v b { font-weight: 600; font-variant-numeric: tabular-nums; }
    .fact.cold .k ha-icon, .fact.cold .v b { color: rgb(var(--ad-info)); }
    .fact.warm .k ha-icon, .fact.warm .v b { color: rgb(var(--ad-warning)); }
    .fact.behind { background: rgba(var(--ad-warning), 0.14); }
    .fact.behind .k { color: rgb(var(--ad-warning)); opacity: 1; }
    .fact.behind .v b { color: rgb(var(--ad-warning)); }
    .fact.ok { cursor: default; }
    .fact.ok .k ha-icon { color: rgb(var(--ad-success)); }

    /* Every room a dot on one line from cold to warm; the comfortable band is the lighter stretch in the middle */
    .scale { position: relative; margin-top: 18px; }
    .track { position: relative; height: calc(8px + var(--lanes, 0) * 14px); }
    .rail {
      position: absolute; left: 0; right: 0; bottom: 3px; height: 2px; border-radius: 1px;
      background: linear-gradient(90deg, rgba(var(--ad-info), 0.55), rgba(var(--ad-on-surface), 0.12) var(--low), rgba(var(--ad-on-surface), 0.12) var(--high), rgba(var(--ad-warning), 0.6));
    }
    .band { position: absolute; bottom: 0; height: 8px; border-radius: 4px; background: rgba(var(--ad-success), 0.28); }
    .dot {
      all: unset; position: absolute; bottom: calc(var(--lane) * 14px); width: 8px; height: 8px; margin-left: -6px; border-radius: 50%;
      border: 2px solid rgb(var(--ad-surface)); background: rgb(var(--ad-success)); cursor: pointer; box-sizing: content-box;
      transition: transform 0.15s ease;
    }
    .dot.cold { background: rgb(var(--ad-info)); }
    .dot.warm { background: rgb(var(--ad-warning)); }
    .dot[disabled] { cursor: default; }
    .dot:not([disabled]):hover, .dot:focus-visible { transform: scale(1.35); }
    .dot:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 1px; }
    .ticks { position: relative; height: 16px; margin-top: 6px; font-size: var(--ad-fs-xs); opacity: var(--ad-o2); font-variant-numeric: tabular-nums; }
    .ticks span { position: absolute; top: 0; transform: translateX(-50%); white-space: nowrap; }
    .ticks span:first-child { transform: none; }
    .ticks span:last-child { transform: translateX(-100%); }
    .ticks .comfort { color: rgb(var(--ad-success)); opacity: 1; }
    .fact .v span { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
    /* Narrow: the coldest and the warmest side by side, the rooms below target beneath them */
    @container (max-width: 560px) {
      .facts { margin-left: 0; width: 100%; display: grid; grid-template-columns: 1fr 1fr; }
      .fact.behind, .fact.ok { grid-column: 1 / -1; }
      .fact.behind .v span { white-space: normal; }
    }
    @media (prefers-reduced-motion: reduce) { .dot { transition: none; } }
  `]

  getGridOptions() {
    return { columns: 'full', rows: 'auto' }
  }

  getCardSize() {
    return 12
  }

  /** The rooms watch their own entities; the house above them follows their thermostats and sensors */
  protected watched() {
    if (this.config!.overview === false) return []
    return this.config!.groups.flatMap(g => g.rooms).filter(r => !r.outdoor).flatMap(r => r.entities)
      .filter(id => id.startsWith('climate.') || id.startsWith('sensor.'))
  }

  private setView(view: View) {
    this.view = view
    try { localStorage.setItem(VIEW_KEY, view) } catch { /* private window: for now only */ }
  }

  private room({ outdoor: _, ...entry }: ClimateRoomEntry, variant: 'card' | 'row') {
    const c = this.config!
    const config = {
      type: 'custom:ad-climate-room', ...entry, variant,
      look: c.look, ...(c.theme ? { theme: c.theme } : {}), ...(c.glass ? { glass: true } : {}),
      ...(c.primary_color ? { primary_color: c.primary_color } : {}), ...(c.access ? { access: c.access } : {}),
    }
    return html`<ad-climate-room .hass=${this.hass} .config=${config}></ad-climate-room>`
  }

  private go(room: OverviewRoom) {
    if (room.path) this.navigate(room.path)
  }

  private temp(value: number, unit: string, digits = 1) {
    return html`${this.number(value, digits)}<small>${degree(unit)}</small>`
  }

  private renderOverview(o: ClimateOverview) {
    const hass = this.hass
    const scale = scaleOf(o)
    const [low, high] = o.comfort
    const tone = (r: OverviewRoom) => (r.temperature < low ? 'cold' : r.temperature > high ? 'warm' : '')
    // Close dots stack upwards, each on the lowest lane where it has room
    const lanes: number[] = []
    const dots = [...o.rooms].sort((a, b) => a.temperature - b.temperature).map(r => {
      const at = scale.at(r.temperature)
      let lane = lanes.findIndex(last => at - last >= CLOSE)
      if (lane < 0) lane = lanes.length
      lanes[lane] = at
      return { r, at, lane }
    })
    const fact = (cls: string, icon: string, label: string, room: OverviewRoom) => html`
      <button class="fact ${cls}" ?disabled=${!room.path} @click=${() => this.go(room)}>
        <span class="k"><ha-icon icon=${icon}></ha-icon>${label}</span>
        <span class="v"><span>${room.name}</span><b>${this.number(room.temperature)}°</b></span>
      </button>`
    const withTarget = o.rooms.some(r => r.target !== undefined)
    const [first] = o.behind
    const behind = first
      ? html`<button class="fact behind" ?disabled=${o.behind.length > 1 || !first.path} @click=${() => o.behind.length === 1 && this.go(first)}>
          <span class="k"><ha-icon icon="mdi:radiator"></ha-icon>${t(hass, 'climate.behind')}</span>
          <span class="v">${o.behind.length === 1
            ? html`<span>${first.name}</span><b>${this.number(first.temperature)}° / ${this.number(first.target!, Number.isInteger(first.target) ? 0 : 1)}°</b>`
            : html`<span>${o.behind.map(r => r.name).join(', ')}</span>`}</span>
        </button>`
      : withTarget
        ? html`<div class="fact ok"><span class="k"><ha-icon icon="mdi:check-circle-outline"></ha-icon>${t(hass, 'climate.thermostats')}</span>
            <span class="v"><span>${t(hass, 'climate.on_target')}</span></span></div>`
        : nothing
    return html`
      <section class="house card" aria-label=${t(hass, 'climate.house')}>
        <div class="top">
          <div class="avg">
            <span class="lbl">${t(hass, 'climate.house')}</span>
            <div class="now">
              <span class="big">${this.temp(o.temperature, o.unit)}</span>
              ${o.humidity !== undefined ? html`<span class="hum"><ha-icon icon="mdi:water-percent"></ha-icon>${this.number(o.humidity, 0)} %</span>` : nothing}
            </div>
          </div>
          <div class="facts">
            ${fact('cold', 'mdi:snowflake', t(hass, 'climate.coldest'), o.coldest)}
            ${fact('warm', 'mdi:fire', t(hass, 'climate.warmest'), o.warmest)}
            ${behind}
          </div>
        </div>
        <div class="scale" style="--low:${scale.at(low)}%;--high:${scale.at(high)}%">
          <div class="track" style="--lanes:${lanes.length - 1}">
            <div class="rail"></div>
            <div class="band" style="left:${scale.at(low)}%;width:${scale.at(high) - scale.at(low)}%"></div>
            ${dots.map(({ r, at, lane }) => html`<button class="dot ${tone(r)}" style="left:${at}%;--lane:${lane}" ?disabled=${!r.path}
              title=${t(hass, 'climate.room_at', { room: r.name, value: `${this.number(r.temperature)}°` })}
              aria-label=${t(hass, 'climate.room_at', { room: r.name, value: `${this.number(r.temperature)}°` })}
              @click=${() => this.go(r)}></button>`)}
          </div>
          <div class="ticks">
            <span style="left:0">${scale.min}°</span>
            <span class="comfort" style="left:${(scale.at(low) + scale.at(high)) / 2}%">${t(hass, 'climate.comfort', { low: this.number(low, 0), high: this.number(high, 0) })}</span>
            <span style="left:100%">${scale.max}°</span>
          </div>
        </div>
      </section>`
  }

  /** The rooms with a sensor HA keeps statistics for, the coldest in focus */
  private renderTrend(o: ClimateOverview) {
    const c = this.config!
    const rooms = o.rooms.filter(r => r.sensor).map(r => ({ area: r.area, name: r.name, sensor: r.sensor!, temperature: r.temperature }))
    if (rooms.length < 2) return nothing
    const config = {
      type: 'custom:ad-climate-trend', rooms, comfort: o.comfort, unit: o.unit, focus: o.coldest.area,
      look: c.look, ...(c.theme ? { theme: c.theme } : {}), ...(c.glass ? { glass: true } : {}), ...(c.primary_color ? { primary_color: c.primary_color } : {}),
    }
    return html`<ad-climate-trend class="trend" .hass=${this.hass} .config=${config}></ad-climate-trend>`
  }

  protected render() {
    const groups = this.config!.groups.filter(g => g.rooms.length)
    const overview = this.config!.overview === false ? undefined : climateOverview(this.hass!, groups.flatMap(g => g.rooms))
    const list = this.view === 'list'
    const button = (view: View, icon: string, label: string) => html`<button aria-pressed=${this.view === view} @click=${() => this.setView(view)}>
      <ha-icon icon=${icon}></ha-icon><span>${label}</span></button>`
    return html`
      ${overview ? this.renderOverview(overview) : nothing}
      ${overview && this.config!.trend !== false ? this.renderTrend(overview) : nothing}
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
