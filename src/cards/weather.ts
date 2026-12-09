// Weather on Home: now (measured by the house's own sensors where configured), the details in one line, warnings,
// and the next days side by side, so the card stays low and the rooms come into view on a tablet. Wide, the hours
// ahead fill what is left of the card beneath: the temperature as a line coloured by how warm it gets, and the chance
// of rain as bars under it.
// HA keeps forecasts out of the state, so the card subscribes to them like HA's own weather card.
import { css, html, nothing, svg } from 'lit'
import { BaseCard, type BaseConfig } from './base'
import { t } from '../i18n'
import { tokens } from '../styles/tokens'
import type { HassEntity, WeatherSensorKey } from '../types'
import {
  activeWarnings, compass, conditionIcon, conditionTone, forecastDays, forecastHours, forecastType, forecastsHourly, temperatureColor, todayDate,
  type ForecastEntry, type ForecastHour, type Warning,
} from '../weather'

interface WeatherConfig extends BaseConfig {
  entity: string
  /** Warning entities (NINA, DWD); without them there is no warning line */
  warnings?: string[]
  /** Sensors at the house; each replaces the forecast service's value */
  sensors?: Partial<Record<WeatherSensorKey, string>>
  /** Days of forecast, 3 by default, 0 for none */
  days?: number
  /** Hours of forecast beneath, on a wide card, 24 by default, 0 for none */
  hours?: number
}

/** A label every this many hours */
const EVERY = 3

interface Detail {
  icon: string
  text: string
  /** Measured by this sensor: a tap shows its history */
  sensor?: string
}

export class AdWeather extends BaseCard<WeatherConfig> {
  static styles = [tokens, css`
    :host { display: block; container-type: inline-size; }
    .card { padding: 16px; cursor: pointer; display: flex; flex-direction: column; gap: 14px; }
    .card:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: -2px; }
    .layout { display: grid; gap: 16px; }
    .now { display: flex; flex-direction: column; gap: 12px; min-width: 0; }

    .top { display: flex; align-items: center; gap: 12px; }
    .cond { --mdc-icon-size: 48px; flex: 0 0 auto; color: rgba(var(--ad-on-surface), 0.7); }
    .cond.sun, .cond.storm { color: rgb(var(--ad-warning)); }
    .cond.wet { color: rgb(var(--ad-info)); }
    .temp { all: unset; font-size: var(--ad-fs-2xl); font-weight: 200; letter-spacing: -0.05em; line-height: 1; font-variant-numeric: tabular-nums; }
    .temp small { font-size: var(--ad-fs-l); font-weight: 300; opacity: var(--ad-o3); margin-left: 2px; vertical-align: top; letter-spacing: 0; }
    .desc { flex: 1; display: flex; flex-direction: column; gap: 4px; min-width: 0; margin-left: 4px; }
    /* Long conditions ("Teilweise bewölkt") wrap rather than lose their end */
    .state { font-size: var(--ad-fs-m); line-height: 1.25; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .sub { font-size: var(--ad-fs-s); opacity: var(--ad-o2); font-variant-numeric: tabular-nums; }

    .details { display: flex; flex-wrap: wrap; gap: 4px 16px; }
    .detail { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; font-size: var(--ad-fs-s); white-space: nowrap; min-width: 0; }
    button.detail { cursor: pointer; }
    button.detail:focus-visible, button.temp:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; border-radius: 4px; }
    .detail ha-icon { --mdc-icon-size: 16px; opacity: var(--ad-o3); }
    .detail span { overflow: hidden; text-overflow: ellipsis; }

    .warns { display: flex; flex-direction: column; gap: 8px; }
    .warn {
      all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 12px; padding: 8px 12px; border-radius: 12px; cursor: pointer;
      background: rgba(var(--tone), 0.12); --tone: var(--ad-warning);
    }
    .warn.ok { --tone: var(--ad-success); }
    .warn.error { --tone: var(--ad-error); }
    .warn ha-icon { --mdc-icon-size: 20px; color: rgb(var(--tone)); flex: 0 0 auto; }
    .warn span { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .warn b { font-weight: 500; font-size: var(--ad-fs-s); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .warn small { font-size: var(--ad-fs-s); opacity: var(--ad-o2); }
    .warn:focus-visible { outline: 2px solid rgb(var(--tone)); }

    /* The next days side by side: weekday, sky, high and low */
    .days {
      display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 4px;
      padding-top: 12px; border-top: 1px solid rgba(var(--ad-on-surface), 0.08);
    }
    .day { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 4px 0; border-radius: 12px; font-size: var(--ad-fs-s); font-variant-numeric: tabular-nums; }
    .day.today { background: rgba(var(--ad-on-surface), 0.05); }
    .weekday { font-size: var(--ad-fs-s); opacity: var(--ad-o2); }
    .day.today .weekday { opacity: 1; font-weight: 500; }
    .day ha-icon { --mdc-icon-size: 22px; color: rgba(var(--ad-on-surface), 0.6); }
    .day ha-icon.sun, .day ha-icon.storm { color: rgb(var(--ad-warning)); }
    .day ha-icon.wet { color: rgb(var(--ad-info)); }
    .temps { display: flex; gap: 6px; white-space: nowrap; }
    .low { opacity: var(--ad-o2); }
    .rain { font-size: var(--ad-fs-xs); line-height: 14px; min-height: 14px; color: rgb(var(--ad-info)); }

    /* The hours ahead: as high as the card leaves room for, never lower than a glance needs */
    .hours { flex: 1 1 auto; display: none; flex-direction: column; min-height: 104px; padding-top: 12px; border-top: 1px solid rgba(var(--ad-on-surface), 0.08); }
    .plot { position: relative; flex: 1 1 auto; min-height: 80px; }
    .plot svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
    .line { fill: none; stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; }
    .area { opacity: 0.1; }
    .bar { position: absolute; bottom: 0; border-radius: 3px 3px 1px 1px; background: rgb(var(--ad-info)); transform: translateX(-50%); }
    .pt { position: absolute; width: 6px; height: 6px; margin: -3px 0 0 -3px; border-radius: 50%; background: rgb(var(--ad-surface)); border: 2px solid var(--c); box-sizing: border-box; }
    .tl {
      position: absolute; transform: translate(-50%, calc(-100% - 6px)); font-size: var(--ad-fs-s); font-variant-numeric: tabular-nums; white-space: nowrap;
    }
    .rp { position: absolute; bottom: 0; transform: translate(-50%, calc(-100% - 2px)); font-size: var(--ad-fs-xs); color: rgb(var(--ad-info)); white-space: nowrap; }
    .ticks { position: relative; height: 16px; margin-top: 6px; font-size: var(--ad-fs-xs); opacity: var(--ad-o2); font-variant-numeric: tabular-nums; }
    .ticks span { position: absolute; transform: translateX(-50%); white-space: nowrap; }
    .ticks .now, .ticks .day { opacity: 1; font-weight: 600; }

    @container (max-width: 400px) {
      .cond { --mdc-icon-size: 40px; }
    }
    /* Wide: now on the left, the days on the right */
    @container (min-width: 600px) {
      .layout { grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); gap: 24px; align-items: center; }
      .days { border-top: 0; padding-top: 0; }
      .hours { display: flex; }
    }
  `]

  private forecast?: ForecastEntry[]
  private unsubscribe?: Promise<(() => void) | undefined>
  private subscribed?: string
  /** The forecast by the hour, a subscription of its own beside the days' */
  private hourly?: ForecastEntry[]
  private unsubscribeHourly?: Promise<(() => void) | undefined>
  private subscribedHourly?: string

  getGridOptions() {
    return { columns: 'full', rows: 'auto' }
  }

  getCardSize() {
    return 4
  }

  connectedCallback() {
    super.connectedCallback()
    if (this.hasUpdated) this.subscribe()
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    this.unsubscribe?.then(off => off?.())
    this.unsubscribe = undefined
    this.subscribed = undefined
    this.unsubscribeHourly?.then(off => off?.())
    this.unsubscribeHourly = undefined
    this.subscribedHourly = undefined
  }

  protected updated() {
    this.subscribe()
    this.subscribeHourly()
  }

  /** The hours, when the service forecasts by the hour and the days come by day; by the hour alone, the days' list serves */
  private subscribeHourly() {
    const c = this.config
    const entity = this.state(c?.entity)
    if (!c || !this.hass || !entity) return
    const wanted = (c.hours ?? 24) > 0 && forecastsHourly(entity) && forecastType(entity) !== 'hourly'
    const key = wanted ? entity.entity_id : ''
    if (key === (this.subscribedHourly ?? '')) return
    this.unsubscribeHourly?.then(off => off?.())
    this.unsubscribeHourly = undefined
    this.subscribedHourly = key || undefined
    this.hourly = undefined
    if (!wanted || !this.hass.connection) return
    this.unsubscribeHourly = this.hass.connection.subscribeMessage<{ forecast?: ForecastEntry[] | null }>(msg => {
      this.hourly = msg.forecast ?? undefined
      this.requestUpdate()
    }, { type: 'weather/subscribe_forecast', forecast_type: 'hourly', entity_id: entity.entity_id }).catch(() => undefined)
  }

  /** Subscribe once per entity and forecast kind; HA pushes a new forecast whenever it changes. */
  private subscribe() {
    const c = this.config
    const entity = this.state(c?.entity)
    if (!c || !this.hass || !entity || (c.days ?? 3) <= 0) return
    const type = forecastType(entity)
    const key = `${entity.entity_id}|${type}`
    if (key === this.subscribed) return
    this.unsubscribe?.then(off => off?.())
    this.unsubscribe = undefined
    this.subscribed = key
    this.forecast = undefined
    if (!type || !this.hass.connection) return
    this.unsubscribe = this.hass.connection.subscribeMessage<{ forecast?: ForecastEntry[] | null }>(msg => {
      this.forecast = msg.forecast ?? undefined
      this.requestUpdate()
    }, { type: 'weather/subscribe_forecast', forecast_type: type, entity_id: entity.entity_id }).catch(() => undefined)
  }

  protected watched() {
    return [this.config!.entity, ...(this.config!.warnings ?? []), ...Object.values(this.config!.sensors ?? {})]
  }

  /** A configured sensor's number, or nothing while it is missing or unavailable. */
  private reading(key: WeatherSensorKey): { entity: HassEntity; n: number; text: string } | undefined {
    const entity = this.state(this.config!.sensors?.[key])
    if (!entity || entity.state === '' || !Number.isFinite(Number(entity.state))) return undefined
    const { value, unit } = this.value(entity)
    return { entity, n: Number(entity.state), text: unit ? `${value} ${unit}` : value }
  }

  private get language() {
    return this.hass!.locale?.language ?? this.hass!.language
  }

  /** Whole numbers stay whole, measured ones keep their tenth. */
  private temp(n: number | undefined) {
    if (n === undefined || !Number.isFinite(Number(n))) return '–'
    return this.number(n, Number.isInteger(Number(n)) ? 0 : 1)
  }

  private time(iso: string) {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return iso
    const sameDay = d.toDateString() === new Date().toDateString()
    return d.toLocaleString(this.language, sameDay ? { hour: '2-digit', minute: '2-digit' } : { weekday: 'short', hour: '2-digit', minute: '2-digit' })
  }

  private renderWarnings() {
    const ids = this.config!.warnings ?? []
    if (!ids.length) return nothing
    const active = activeWarnings(this.hass!, ids)
    const open = (e: Event, id: string) => { e.stopPropagation(); this.moreInfo(id) }
    if (!active.length) {
      return html`<div class="warns"><button class="warn ok" @click=${(e: Event) => open(e, ids[0]!)}>
        <ha-icon icon="mdi:shield-check-outline"></ha-icon><span><b>${t(this.hass, 'no_warnings')}</b></span>
      </button></div>`
    }
    return html`<div class="warns">${active.map((w: Warning) => html`
      <button class="warn ${w.severity}" @click=${(e: Event) => open(e, w.entity_id)}>
        <ha-icon icon=${w.severity === 'error' ? 'mdi:alert-octagon-outline' : 'mdi:alert-outline'}></ha-icon>
        <span><b>${w.headline}</b>${w.until ? html`<small>${t(this.hass, 'until', { time: this.time(w.until) })}</small>` : nothing}</span>
      </button>`)}</div>`
  }

  protected render() {
    const c = this.config!
    const weather = this.state(c.entity)
    if (!weather) return nothing
    const a = weather.attributes
    // Sensors at the house know what it is like here better than a forecast service
    const temperature = this.reading('temperature')
    const now: number | undefined = temperature?.n ?? a.temperature
    const unit = String(temperature?.entity.attributes.unit_of_measurement ?? a.temperature_unit ?? '°C')
    const days = forecastDays(this.forecast ?? a.forecast).slice(0, c.days ?? 3)
    const today = days[0]?.date === todayDate() ? days[0] : undefined
    const points = t(this.hass, 'compass').split(',')

    const humidity = this.reading('humidity')
    const wind = this.reading('wind_speed')
    const bearing = this.reading('wind_bearing')
    const dir = compass(bearing?.n ?? a.wind_bearing, points)
    const pressure = this.reading('pressure')
    const rain = this.reading('rain')
    const light = this.reading('illuminance')
    const details: Detail[] = [
      humidity ? { icon: 'mdi:water-percent', text: humidity.text, sensor: humidity.entity.entity_id }
        : a.humidity !== undefined ? { icon: 'mdi:water-percent', text: `${this.number(a.humidity, 0)} %` } : undefined,
      wind ? { icon: 'mdi:weather-windy', text: `${wind.text}${dir ? ` ${dir}` : ''}`, sensor: wind.entity.entity_id }
        : a.wind_speed !== undefined ? { icon: 'mdi:weather-windy', text: `${this.temp(a.wind_speed)} ${a.wind_speed_unit ?? ''}${dir ? ` ${dir}` : ''}` } : undefined,
      pressure ? { icon: 'mdi:gauge', text: pressure.text, sensor: pressure.entity.entity_id }
        : a.pressure !== undefined ? { icon: 'mdi:gauge', text: `${this.number(a.pressure, 0)} ${a.pressure_unit ?? ''}` } : undefined,
      rain ? { icon: 'mdi:weather-pouring', text: rain.text, sensor: rain.entity.entity_id } : undefined,
      light ? { icon: 'mdi:brightness-5', text: light.text, sensor: light.entity.entity_id } : undefined,
      a.visibility !== undefined ? { icon: 'mdi:eye-outline', text: `${this.temp(a.visibility)} ${a.visibility_unit ?? ''}` } : undefined,
      a.uv_index !== undefined ? { icon: 'mdi:white-balance-sunny', text: `UV ${this.number(a.uv_index, 0)}` } : undefined,
    ].filter((d): d is Detail => !!d).slice(0, 6)

    const sub = [
      today?.high !== undefined && today.low !== undefined ? `↑ ${this.temp(today.high)}°  ↓ ${this.temp(today.low)}°` : undefined,
      // Measured here: what the service says next to it, so a sensor in the sun or indoors shows up
      temperature && a.temperature !== undefined ? t(this.hass, 'service_value', { t: `${this.temp(a.temperature)}°` })
        : a.apparent_temperature !== undefined && Math.round(a.apparent_temperature) !== Math.round(Number(now)) ? t(this.hass, 'feels_like', { t: `${this.temp(a.apparent_temperature)}°` }) : undefined,
    ].filter((x): x is string => !!x)
    const open = (id: string) => (e: Event) => { e.stopPropagation(); this.moreInfo(id) }

    return html`<div class="card" role="button" tabindex="0" aria-label=${t(this.hass, 'weather')}
      @click=${() => this.moreInfo(weather.entity_id)} @keydown=${(e: KeyboardEvent) => e.key === 'Enter' && this.moreInfo(weather.entity_id)}>
      <div class="layout">
        <div class="now">
          <div class="top">
            <ha-icon class="cond ${conditionTone(weather.state)}" icon=${conditionIcon(weather.state)}></ha-icon>
            ${temperature ? html`<button class="temp" @click=${open(temperature.entity.entity_id)}>${this.temp(now)}<small>${unit}</small></button>`
              : html`<span class="temp">${this.temp(now)}<small>${unit}</small></span>`}
            <span class="desc">
              <span class="state">${this.hass!.formatEntityState?.(weather) ?? weather.state}</span>
              ${sub.map(line => html`<span class="sub">${line}</span>`)}
            </span>
          </div>
          ${details.length ? html`<div class="details">${details.map(d => d.sensor
            ? html`<button class="detail" @click=${open(d.sensor)}><ha-icon icon=${d.icon}></ha-icon><span>${d.text}</span></button>`
            : html`<span class="detail"><ha-icon icon=${d.icon}></ha-icon><span>${d.text}</span></span>`)}</div>` : nothing}
          ${this.renderWarnings()}
        </div>
        ${days.length ? this.renderDays(days, today) : nothing}
      </div>
      ${this.renderHours(unit)}
    </div>`
  }

  /**
   * The hours ahead across the card: a label every three hours (the first says "now", midnight the weekday), the
   * temperature at each label over its point on the line, and the chance of rain as a bar per hour, with the figure
   * where it peaks.
   */
  private renderHours(unit: string) {
    const c = this.config!
    const wanted = c.hours ?? 24
    if (wanted <= 0) return nothing
    const entity = this.state(c.entity)
    const source = forecastType(entity) === 'hourly' ? this.forecast : this.hourly
    const hours = forecastHours(source, Date.now(), wanted)
    if (hours.length < 6) return nothing
    const n = hours.length
    const x = (i: number) => ((i + 0.5) / n) * 100
    // Rain takes the bottom of the plot when there is any; the line keeps clear of it and of its labels on top
    const chance = (h: ForecastHour) => h.rain ?? (h.amount !== undefined ? Math.min(100, h.amount * 50) : 0)
    const wet = hours.some(h => chance(h) >= 10)
    const temps = hours.map(h => h.temperature)
    const lo = Math.min(...temps)
    const hi = Math.max(...temps)
    const span = Math.max(hi - lo, 4)
    const mid = (hi + lo) / 2
    const top = 26
    const bottom = wet ? 66 : 88
    const y = (temp: number) => bottom - ((temp - (mid - span / 2)) / span) * (bottom - top)
    // A smooth line through the hours (Catmull-Rom as Bézier curves), in a 1000 × 100 box stretched to the plot
    const pts = hours.map((h, i) => [x(i) * 10, y(h.temperature)] as const)
    let d = `M${pts[0]![0]},${pts[0]![1]}`
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)]!
      const p1 = pts[i]!
      const p2 = pts[i + 1]!
      const p3 = pts[Math.min(pts.length - 1, i + 2)]!
      d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`
    }
    const area = `${d} L${pts[pts.length - 1]![0]},100 L${pts[0]![0]},100 Z`
    // Labels: now, then every third hour of the clock, never right beside now
    const marks = hours.map((h, i) => ({ h, i })).filter(({ h, i }) => i === 0 || (i >= 2 && new Date(h.time).getHours() % EVERY === 0))
    const peak = wet ? hours.reduce((best, h, i) => (chance(h) > chance(hours[best]!) ? i : best), 0) : -1
    const label = (h: ForecastHour, i: number) => {
      if (i === 0) return t(this.hass, 'weather.now')
      const date = new Date(h.time)
      return date.getHours() === 0
        ? date.toLocaleDateString(this.language, { weekday: 'short' }).replace(/\.$/, '')
        : date.toLocaleTimeString(this.language, { hour: 'numeric' }).replace(/\s?(Uhr|h)$/i, '')
    }
    const color = (temp: number) => temperatureColor(temp, unit)
    return html`<div class="hours" aria-label=${t(this.hass, 'weather.hours', { n: String(n) })}>
      <div class="plot">
        <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="temp" x1="0" x2="1000" y1="0" y2="0" gradientUnits="userSpaceOnUse">
              ${pts.map((p, i) => svg`<stop offset=${p[0]} stop-color=${color(hours[i]!.temperature)}></stop>`)}
            </linearGradient>
          </defs>
          <path class="area" d=${area} fill="url(#temp)"></path>
          <path class="line" d=${d} stroke="url(#temp)" vector-effect="non-scaling-stroke"></path>
        </svg>
        ${wet ? hours.map((h, i) => chance(h) >= 10 ? html`<span class="bar" style="left:${x(i)}%;width:${Math.max(2, 55 / n)}%;height:${(chance(h) / 100) * 26}%;opacity:${0.3 + (chance(h) / 100) * 0.6}"></span>` : nothing) : nothing}
        ${peak >= 0 ? html`<span class="rp" style="left:${x(peak)}%;bottom:${(chance(hours[peak]!) / 100) * 26}%">${Math.round(chance(hours[peak]!))} %</span>` : nothing}
        ${marks.map(({ h, i }) => html`
          <span class="pt" style="left:${x(i)}%;top:${y(h.temperature)}%;--c:${color(h.temperature)}"></span>
          <span class="tl" style="left:${x(i)}%;top:${y(h.temperature)}%">${this.temp(Math.round(h.temperature))}°</span>`)}
      </div>
      <div class="ticks">${marks.map(({ h, i }) => {
        const midnight = i > 0 && new Date(h.time).getHours() === 0
        return html`<span class=${i === 0 ? 'now' : midnight ? 'day' : ''} style="left:${x(i)}%">${label(h, i)}</span>`
      })}</div>
    </div>`
  }

  private renderDays(days: ReturnType<typeof forecastDays>, today?: ReturnType<typeof forecastDays>[number]) {
    // A rain line only when some day is likely to be wet
    const rain = days.some(d => (d.precipitation_probability ?? 0) >= 30)
    return html`<div class="days">${days.map(d => {
      const isToday = d === today
      const label = isToday ? t(this.hass, 'today') : new Date(`${d.date}T12:00:00`).toLocaleDateString(this.language, { weekday: 'short' }).replace(/\.$/, '')
      return html`<div class="day ${isToday ? 'today' : ''}">
        <span class="weekday">${label}</span>
        <ha-icon class=${conditionTone(d.condition)} icon=${conditionIcon(d.condition)}></ha-icon>
        <span class="temps"><span class="high">${this.temp(d.high ?? d.low)}°</span><span class="low">${this.temp(d.low ?? d.high)}°</span></span>
        ${rain ? html`<span class="rain">${(d.precipitation_probability ?? 0) >= 30 ? `${Math.round(d.precipitation_probability!)} %` : ''}</span>` : nothing}
      </div>`
    })}</div>`
  }
}
