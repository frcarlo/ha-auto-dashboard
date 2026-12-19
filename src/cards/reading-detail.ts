import { css, html, nothing } from 'lit'
import { DetailCard } from './detail-base'
import { readingStats, sensorHistory, type SensorChange } from '../detail'
import { t } from '../i18n'
import { LOW_BATTERY } from '../model'
import { deviceClassOf, entityIcon, isUnavailable } from '../presentation'
import { sparkPath } from '../sparkline'
import { detail } from '../styles/detail'
import { tokens } from '../styles/tokens'
import type { HassEntity } from '../types'

const DAY = 86_400_000

export class AdReadingDetail extends DetailCard {
  static properties = { ...DetailCard.properties, days: { state: true }, changes: { state: true } }
  days = 1
  changes?: SensorChange[]
  private request = ''
  private loadedAt = 0

  static styles = [tokens, detail, css`
    .disc { text-align: center; }
    .disc .reading { max-width: 84%; overflow-wrap: anywhere; font-weight: 600; line-height: 1.15; font-variant-numeric: tabular-nums; }
    .reading ha-icon { display: block; margin: 0 auto 6px; --mdc-icon-size: 30px; }
    .reading small { display: block; font-size: var(--ad-fs-l); font-weight: 400; opacity: var(--ad-o2); }
    .state { max-width: 100%; overflow-wrap: anywhere; }
    .chips { justify-content: center; }
    svg { display: block; width: 100%; height: 96px; margin: 16px 0 6px; color: rgb(var(--tone)); }
    .axis, .stats { display: flex; justify-content: space-between; font-size: var(--ad-fs-xs); }
    .axis { opacity: var(--ad-o2); }
    .stats { margin-top: 16px; }
    .stats div { flex: 1; min-width: 0; text-align: center; overflow-wrap: anywhere; }
    .stats div + div { border-left: 1px solid rgba(var(--ad-on-surface), .12); }
    .stats strong { display: block; font-size: var(--ad-fs-m); margin-top: 4px; }
    .row { cursor: default; }
    .row .v { max-width: 60%; overflow: hidden; text-overflow: ellipsis; }
    .note { margin: 16px auto 0; }
  `]

  private tone(entity: HassEntity) {
    if (isUnavailable(entity)) return '--ad-on-surface'
    const n = Number(entity.state)
    switch (deviceClassOf(entity)) {
      case 'temperature': return n < (entity.attributes.unit_of_measurement === '°F' ? 68 : 20) ? '--ad-info' : '--ad-warning'
      case 'battery': return n <= LOW_BATTERY ? '--ad-error' : n < 40 ? '--ad-warning' : '--ad-success'
      case 'power': case 'energy': return '--ad-warning'
      case 'humidity': return '--ad-info'
      default: return '--ad-primary'
    }
  }

  protected updated() {
    const id = this.entity?.entity_id
    if (!id || !this.hass) return
    const key = id + '/' + this.days
    const now = Date.now()
    if (key === this.request && now - this.loadedAt < 60_000) return
    if (key !== this.request) this.changes = undefined
    this.request = key
    this.loadedAt = now
    void sensorHistory(this.hass, id, now - this.days * DAY).catch(() => []).then(changes => {
      if (key === this.request && now === this.loadedAt) this.changes = changes
    })
  }

  private date(iso: string) {
    return new Date(iso).toLocaleString(this.hass!.locale?.language ?? this.hass!.language, { dateStyle: 'medium', timeStyle: 'short' })
  }

  private recent(entity: HassEntity, timestamp: boolean) {
    const changes = this.changes?.filter((c, i, all) => c.lu * 1000 > this.loadedAt - DAY && c.s !== all[i - 1]?.s).slice(-5).reverse()
    if (!changes?.length) return nothing
    return html`<div class="section"><div class="label">${t(this.hass, 'rd.changes')}</div>
      <div class="rows">${changes.map(c => html`<div class="row">
        <span class="n">${timestamp && Number.isFinite(Date.parse(c.s)) ? this.date(c.s) : this.stateText({ ...entity, state: c.s })}</span>
        <span class="v">${this.ago(new Date(c.lu * 1000).toISOString())}</span>
      </div>`)}</div></div>`
  }

  private chart(entity: HassEntity) {
    const stats = this.changes && readingStats(this.changes)
    const points = stats?.points ?? []
    const path = stats && sparkPath([...points, [this.loadedAt, Number(entity.state)]], 360, 96)
    const language = this.hass!.locale?.language ?? this.hass!.language
    return html`<div class="section">
      <div class="chips" role="group" aria-label=${t(this.hass, 'power_history')}>${[1, 7].map(d => html`
        <button class="chip" aria-pressed=${this.days === d} @click=${() => { this.days = d }}>${t(this.hass, d === 1 ? 'rd.day' : 'rd.week')}</button>`)}</div>
      ${stats && path ? html`<svg viewBox="0 0 360 96" preserveAspectRatio="none" role="img" aria-label=${t(this.hass, 'power_history')}>
        <defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".28"></stop>
          <stop offset="1" stop-color="currentColor" stop-opacity=".02"></stop></linearGradient></defs>
        <path d=${path.area} fill="url(#fade)"></path><path d=${path.line} fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"></path>
      </svg><div class="axis">${[0, .25, .5, .75, 1].map(f => {
        const date = new Date(points[0]![0] + f * (this.loadedAt - points[0]![0]))
        return html`<span>${f === 1 ? t(this.hass, 'sd.now') : this.days === 1 ? date.toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' }) : date.toLocaleDateString(language, { day: 'numeric', month: 'short' })}</span>`
      })}</div>
      <div class="stats">${(['min', 'avg', 'max'] as const).map(k => {
        const { value, unit } = this.value({ ...entity, state: String(stats[k]) })
        return html`<div>${t(this.hass, `rd.${k}` as const)}<strong>${value} ${unit}</strong></div>`
      })}</div>` : this.changes ? html`<div class="note">${t(this.hass, 'rd.empty')}</div>` : nothing}
    </div>`
  }

  protected render() {
    const entity = this.entity
    if (!entity || !this.hass) return nothing
    const kind = deviceClassOf(entity)
    const timestamp = kind === 'timestamp'
    const dated = timestamp && Number.isFinite(Date.parse(entity.state))
    const numeric = !timestamp && kind !== 'enum' && !!entity.state.trim() && Number.isFinite(Number(entity.state))
    const { value, unit } = this.value(entity)
    const icon = html`<ha-icon icon=${entity.attributes.icon ?? (timestamp ? 'mdi:clock-outline' : entityIcon(entity, true))}></ha-icon>`
    const buttons = this.deviceButtonActions()
    return html`<div class="wrap" style="--tone:var(${this.tone(entity)})">
      <div class="disc">${numeric ? html`<div class="reading" style="font-size:${Math.max(16, Math.min(46, 236 / value.length))}px">${icon}${value}<small>${unit}</small></div>` : icon}</div>
      <div class="state">
        ${numeric ? nothing : html`<strong>${dated ? this.ago(entity.state) : this.stateText(entity)}</strong>`}
        <span class="facts">${dated ? this.date(entity.state) : entity.last_changed ? this.ago(entity.last_changed) : nothing}${this.batteryFact(entity)}</span>
      </div>
      ${numeric ? this.chart(entity) : this.recent(entity, timestamp)}
      ${buttons.length ? html`<div class="actions">${buttons}</div>` : nothing}
      ${this.renderChoices()}${this.renderReadings()}
    </div>`
  }
}
