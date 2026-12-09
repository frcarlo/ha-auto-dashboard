// The last day of every room on one chart, beneath the house on the climate page. One room is in focus: its curve
// drawn strong with the area beneath it, the others thin behind. The rooms below the chart are its legend with what
// each measures now; a tap brings a room to the front. A finger or the mouse on the chart reads every room at that
// moment: the line marks the time, and the rooms below say how warm each was then. The comfortable band lies
// behind the curves, as on the scale above.
import { css, html, nothing, svg } from 'lit'
import { BaseCard, type BaseConfig } from './base'
import { t } from '../i18n'
import { TREND_HOURS, TREND_REFRESH, fetchTrend, trendArea, trendPath, trendRange, valueAt, type Series } from '../climate-trend'
import { tokens } from '../styles/tokens'

export interface TrendRoom {
  area: string
  name: string
  sensor: string
  temperature: number
}

interface ClimateTrendConfig extends BaseConfig {
  rooms: TrendRoom[]
  comfort: [number, number]
  unit: string
  /** The room in focus at first, else the first */
  focus?: string
}

/** A label on the time axis every this many hours */
const EVERY = 6

export class AdClimateTrend extends BaseCard<ClimateTrendConfig> {
  static properties = { ...BaseCard.properties, picked: { state: true }, at: { state: true }, series: { state: true } }
  picked?: string
  /** The moment read off the chart, while a finger or the mouse is on it */
  at?: number
  series: Record<string, Series> = {}

  private fetched = ''
  private fetchedAt = 0
  private timer?: ReturnType<typeof setInterval>

  static styles = [tokens, css`
    :host { display: block; }
    .card { padding: 14px 18px 14px; }
    .head { display: flex; align-items: baseline; gap: 10px; margin-bottom: 10px; }
    .head .lbl { font-size: var(--ad-fs-s); opacity: var(--ad-o2); }
    .head .time { margin-left: auto; font-size: var(--ad-fs-s); font-weight: 600; font-variant-numeric: tabular-nums; }
    .chart { display: grid; grid-template-columns: auto 1fr; column-gap: 8px; }
    .axis { position: relative; width: 22px; font-size: var(--ad-fs-xs); opacity: var(--ad-o2); font-variant-numeric: tabular-nums; }
    .axis span { position: absolute; right: 0; transform: translateY(-50%); }
    .plot { position: relative; height: 180px; touch-action: pan-y; cursor: crosshair; }
    .plot svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
    .grid line { stroke: rgba(var(--ad-on-surface), 0.07); stroke-width: 1; }
    .band { fill: rgba(var(--ad-success), 0.1); }
    .back { fill: none; stroke: rgba(var(--ad-on-surface), 0.22); stroke-width: 1.25; stroke-linejoin: round; }
    .fore { fill: none; stroke: rgb(var(--ad-primary)); stroke-width: 2.5; stroke-linejoin: round; stroke-linecap: round; }
    .under { fill: rgba(var(--ad-primary), 0.1); }
    .cursor { position: absolute; top: 0; bottom: 0; width: 1px; background: rgba(var(--ad-on-surface), 0.35); pointer-events: none; }
    .mark {
      position: absolute; width: 9px; height: 9px; margin: -4.5px 0 0 -4.5px; border-radius: 50%; pointer-events: none;
      background: rgb(var(--ad-primary)); border: 2px solid rgb(var(--ad-surface)); box-sizing: content-box;
    }
    .hours { position: relative; height: 16px; margin-top: 6px; font-size: var(--ad-fs-xs); opacity: var(--ad-o2); font-variant-numeric: tabular-nums; }
    .hours span { position: absolute; transform: translateX(-50%); white-space: nowrap; }
    .hours span:last-child { transform: translateX(-100%); }
    .rooms { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
    .room {
      all: unset; box-sizing: border-box; display: inline-flex; align-items: baseline; gap: 6px; padding: 5px 10px; border-radius: 10px;
      background: rgba(var(--ad-on-surface), 0.05); font-size: var(--ad-fs-s); cursor: pointer; white-space: nowrap;
    }
    .room:hover { background: rgba(var(--ad-on-surface), 0.09); }
    .room:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
    .room b { font-weight: 600; font-variant-numeric: tabular-nums; }
    .room.cold b { color: rgb(var(--ad-info)); }
    .room.warm b { color: rgb(var(--ad-warning)); }
    .room[aria-pressed=true] { background: rgba(var(--ad-primary), 0.16); color: rgb(var(--ad-primary)); }
    .room[aria-pressed=true] b { color: inherit; }
    .room.none b { opacity: var(--ad-o3); font-weight: 400; }
    .empty { padding: 24px 0; text-align: center; font-size: var(--ad-fs-s); opacity: var(--ad-o2); }
  `]

  getGridOptions() {
    return { columns: 'full', rows: 'auto' }
  }

  connectedCallback() {
    super.connectedCallback()
    // A new five-minute mean now and then
    this.timer = setInterval(() => this.load(true), TREND_REFRESH)
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    clearInterval(this.timer)
  }

  protected updated() {
    this.load(false)
  }

  private load(again: boolean) {
    const sensors = (this.config?.rooms ?? []).map(r => r.sensor)
    const key = sensors.join(',')
    if (!this.hass || !key || (!again && key === this.fetched)) return
    if (again && Date.now() - this.fetchedAt < TREND_REFRESH / 2) return
    this.fetched = key
    this.fetchedAt = Date.now()
    fetchTrend(this.hass, sensors, Date.now())
      .then(series => { this.series = series })
      .catch(() => { /* no statistics (recorder off, no access): the card says so */ })
  }

  private pointer(ev: PointerEvent, from: number, to: number) {
    const box = (ev.currentTarget as HTMLElement).getBoundingClientRect()
    const f = Math.min(1, Math.max(0, (ev.clientX - box.left) / box.width))
    this.at = from + f * (to - from)
  }

  protected render() {
    const c = this.config!
    const hass = this.hass
    const rooms = c.rooms.filter(r => this.series[r.sensor])
    const focus = rooms.find(r => r.area === this.picked) ?? rooms.find(r => r.area === c.focus) ?? rooms[0]
    const to = Date.now()
    const from = to - TREND_HOURS * 3_600_000
    const [low, high] = c.comfort
    const range = trendRange(rooms.map(r => this.series[r.sensor]!), c.comfort)
    const [lo, hi] = range
    const y = (v: number) => (1 - (v - lo) / (hi - lo)) * 100
    const x = (time: number) => ((time - from) / (to - from)) * 100
    const step = hi - lo > 10 ? 4 : 2
    const lines: number[] = []
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) lines.push(v)
    // Every sixth hour of the clock across the day
    const hours: number[] = []
    const first = new Date(from)
    first.setMinutes(0, 0, 0)
    for (let time = first.getTime() + 3_600_000; time < to - 2 * 3_600_000; time += 3_600_000) {
      if (new Date(time).getHours() % EVERY === 0) hours.push(time)
    }
    const clock = (time: number) => new Date(time).toLocaleTimeString(this.hass?.locale?.language ?? this.hass?.language, { hour: '2-digit', minute: '2-digit' })
    const reading = (r: TrendRoom) => (this.at === undefined ? r.temperature : valueAt(this.series[r.sensor], this.at))
    const tone = (v: number | undefined) => (v === undefined ? 'none' : v < low ? 'cold' : v > high ? 'warm' : '')
    const fore = focus ? trendPath(this.series[focus.sensor]!, from, to, range) : ''
    const focusAt = focus && this.at !== undefined ? valueAt(this.series[focus.sensor], this.at) : undefined
    return html`<section class="card" aria-label=${t(hass, 'climate.trend')}>
      <div class="head">
        <span class="lbl">${t(hass, 'climate.trend')}</span>
        ${this.at !== undefined ? html`<span class="time">${clock(this.at)}</span>` : nothing}
      </div>
      ${!rooms.length ? html`<div class="empty">${t(hass, 'climate.trend_none')}</div>` : html`
        <div class="chart">
          <div class="axis">${lines.map(v => html`<span style="top:${y(v)}%">${v}°</span>`)}</div>
          <div class="plot"
            @pointermove=${(ev: PointerEvent) => this.pointer(ev, from, to)}
            @pointerdown=${(ev: PointerEvent) => this.pointer(ev, from, to)}
            @pointerleave=${() => { this.at = undefined }}
            @pointercancel=${() => { this.at = undefined }}>
            <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
              <rect class="band" x="0" width="1000" y=${y(high)} height=${y(low) - y(high)}></rect>
              <g class="grid">${lines.map(v => svg`<line x1="0" x2="1000" y1=${y(v)} y2=${y(v)} vector-effect="non-scaling-stroke"></line>`)}</g>
              ${rooms.filter(r => r !== focus).map(r => svg`<path class="back" d=${trendPath(this.series[r.sensor]!, from, to, range)} vector-effect="non-scaling-stroke"></path>`)}
              ${fore ? svg`
                <path class="under" d=${trendArea(this.series[focus!.sensor]!, from, to, range)}></path>
                <path class="fore" d=${fore} vector-effect="non-scaling-stroke"></path>` : nothing}
            </svg>
            ${this.at !== undefined ? html`<div class="cursor" style="left:${x(this.at)}%"></div>` : nothing}
            ${focusAt !== undefined ? html`<div class="mark" style="left:${x(this.at!)}%;top:${y(focusAt)}%"></div>` : nothing}
          </div>
          <div></div>
          <div class="hours">${hours.map(time => html`<span style="left:${x(time)}%">${clock(time)}</span>`)}<span style="left:100%">${t(hass, 'weather.now')}</span></div>
        </div>
        <div class="rooms" role="group">
          ${rooms.map(r => {
            const v = reading(r)
            return html`<button class="room ${tone(v)}" aria-pressed=${r === focus} @click=${() => { this.picked = r.area }}>
              <span>${r.name}</span><b>${v === undefined ? '–' : `${this.number(v)}°`}</b>
            </button>`
          })}
        </div>`}
    </section>`
  }
}
