// An on/off sensor up close (water leak, smoke, a door, motion), in the dashboard's window in place of HA's dialog:
// a large disc green while all is well and red when it raises the alarm (in the accent for a door or motion), what it
// says and since when, its battery, the last 24 hours as a strip with the times it went on, and the other
// readings of its device beneath. After the water leak detector in Phenomenon Studio's "Sentry" shot on Dribbble.
import { css, html, nothing } from 'lit'
import { DetailCard } from './detail-base'
import { t } from '../i18n'
import { ALARM_CLASSES } from '../detail'
import { deviceClassOf, entityIcon, isUnavailable } from '../presentation'
import { tokens } from '../styles/tokens'
import { detail } from '../styles/detail'
import type { HassEntity } from '../types'

const DAY = 86_400_000
/** How often the strip is read again while the window is open */
const REFRESH = 60_000

/** Stretches of "on" within the last day, as fractions of it, and the times it went on, newest first */
export function onStretches(changes: { s: string; lu: number }[], now: number, since = now - DAY) {
  const spans: { from: number; to: number }[] = []
  const starts: number[] = []
  let open: number | undefined
  for (const c of [...changes].sort((a, b) => a.lu - b.lu)) {
    const at = Math.max(c.lu * 1000, since)
    if (c.s === 'on' && open === undefined) {
      open = at
      if (c.lu * 1000 >= since) starts.push(c.lu * 1000)
    } else if (c.s !== 'on' && open !== undefined) {
      spans.push({ from: open, to: at })
      open = undefined
    }
  }
  if (open !== undefined) spans.push({ from: open, to: now })
  const span = now - since
  return {
    spans: spans.map(s => ({ left: (s.from - since) / span, width: Math.max((s.to - s.from) / span, 0.004) })),
    starts: starts.reverse(),
  }
}

export class AdSensorDetail extends DetailCard {
  static properties = { ...DetailCard.properties, history: { state: true } }

  history?: { s: string; lu: number }[]
  private loadedAt = 0
  private loading = false

  static styles = [tokens, detail, css`
    .day { width: 100%; }
    .strip { position: relative; height: 28px; border-radius: 10px; overflow: hidden; background: rgba(var(--ad-on-surface), 0.06); }
    .strip span { position: absolute; top: 0; bottom: 0; background: rgb(var(--tone)); opacity: 0.85; border-radius: 3px; }
    .hours { display: flex; justify-content: space-between; margin-top: 6px; font-size: var(--ad-fs-xs); opacity: var(--ad-o3); font-variant-numeric: tabular-nums; }
    .times { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
    .times span {
      font-size: var(--ad-fs-xs); padding: 4px 10px; border-radius: var(--ad-pill, 999px); font-variant-numeric: tabular-nums;
      background: rgba(var(--tone), 0.12); color: rgb(var(--tone));
    }
  `]

  private alarm(entity: HassEntity) {
    return ALARM_CLASSES.includes(String(deviceClassOf(entity) ?? ''))
  }

  private tone(entity: HassEntity) {
    if (isUnavailable(entity)) return '--ad-on-surface'
    const on = entity.state === 'on'
    if (this.alarm(entity)) return on ? '--ad-error' : '--ad-success'
    return on ? '--ad-warning' : '--ad-on-surface'
  }

  protected updated() {
    if (!this.loading && Date.now() - this.loadedAt > REFRESH) void this.load()
  }

  private async load() {
    const hass = this.hass
    const id = this.config?.entity
    if (!hass?.callWS || !id) return
    this.loading = true
    this.loadedAt = Date.now()
    try {
      const result = await hass.callWS<Record<string, { s: string; lu: number }[]>>({
        type: 'history/history_during_period', start_time: new Date(Date.now() - DAY).toISOString(), entity_ids: [id],
        minimal_response: true, no_attributes: true, significant_changes_only: false,
      })
      this.history = result?.[id] ?? []
    } catch {
      // No history (recorder off, no access): the window goes without the strip
      this.history = undefined
    } finally {
      this.loading = false
    }
  }

  private time(ms: number) {
    return new Date(ms).toLocaleTimeString(this.hass?.locale?.language ?? this.hass?.language, { hour: '2-digit', minute: '2-digit' })
  }

  private renderDay(now: number) {
    if (!this.history?.length) return nothing
    const { spans, starts } = onStretches(this.history, now)
    const hours = [24, 18, 12, 6, 0].map(h => this.time(now - h * 3_600_000))
    return html`<div class="section day">
      <div class="label">${t(this.hass, 'sd.day')}</div>
      <div class="strip" role="img" aria-label=${t(this.hass, 'sd.times', { n: starts.length })}>
        ${spans.map(s => html`<span style="left:${s.left * 100}%;width:${s.width * 100}%"></span>`)}
      </div>
      <div class="hours">${hours.map((h, i) => html`<span>${i === hours.length - 1 ? t(this.hass, 'sd.now') : h}</span>`)}</div>
      ${starts.length ? html`<div class="times">${starts.slice(0, 8).map(s => html`<span>${this.time(s)}</span>`)}
        ${starts.length > 8 ? html`<span>+${starts.length - 8}</span>` : nothing}</div>` : nothing}
    </div>`
  }

  protected render() {
    const entity = this.entity
    const hass = this.hass
    if (!entity || !hass) return nothing
    const on = entity.state === 'on'
    const raised = this.alarm(entity) && on
    return html`<div class="wrap" style="--tone: var(${this.tone(entity)})">
      <div class="disc ${raised ? 'working' : ''}" role="img" aria-label=${this.stateText(entity)}>
        <ha-icon icon=${(entity.attributes.icon as string | undefined) ?? entityIcon(entity, on)}></ha-icon>
      </div>
      <div class="state">
        <strong class="tone">${this.stateText(entity)}</strong>
        <span class="facts">
          <span>${entity.last_changed ? this.ago(entity.last_changed) : nothing}</span>
          ${this.batteryFact(entity)}
        </span>
      </div>
      ${this.renderDay(Date.now())}
      ${this.deviceButtonActions().length ? html`<div class="actions">${this.deviceButtonActions()}</div>` : nothing}
      ${this.renderReadings(r => ALARM_CLASSES.includes(String(deviceClassOf(r) ?? '')) && r.state === 'on')}
    </div>`
  }
}
