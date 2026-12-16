// The heating schedule of Preset Heating Schedule on the climate page: above, the switches that steer the whole
// plan (control the thermostats or only show what would be set, the boost window, home or away); beneath, every zone
// with its week as seven bars in the colours of its presets, the boost window striped over them, a line for now and
// what the zone does until when. Thermostats turned by hand or kept on frost or boost show with a way back to the
// plan. The weeks come from the integration's subscription; changing them opens its own panel.
import { css, html, nothing } from 'lit'
import { BaseCard, type BaseConfig } from './base'
import { t, type Key } from '../i18n'
import { entityName, shortName } from '../presentation'
import {
  PS_DAYS, PS_DOMAIN, PS_PANEL, PS_PRESETS, effectiveRuns, psDayOf, zoneStatus, type PsDay, type PsState, type PsThermostat, type PsZone,
} from '../preset-schedule'
import { tokens } from '../styles/tokens'

interface PresetScheduleConfig extends BaseConfig {
  /** The zone sensors */
  zones: string[]
  control?: string
  boost?: string
  presence?: string
}

const DAY_MINUTES = 24 * 60
/** A Monday, to name the days in the user's language */
const MONDAY = new Date(2024, 0, 1)
const PRESENCE = ['auto', 'home', 'away'] as const

export class AdPresetSchedule extends BaseCard<PresetScheduleConfig> {
  static properties = {
    ...BaseCard.properties,
    data: { state: true },
    failed: { state: true },
  }

  data?: PsState
  failed = false
  private unsubscribe?: Promise<() => void>
  private minuteTimer?: number

  static styles = [tokens, css`
    :host {
      display: block;
      --ps-frost: var(--ad-info);
      --ps-eco: var(--ad-success);
      --ps-comfort: var(--ad-warning);
      --ps-boost: var(--ad-error);
    }
    .wrap { display: flex; flex-direction: column; gap: 16px; }

    /* The plan as a whole */
    .controls { height: auto; padding: 12px 16px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
    .group { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; }
    .group .k { font-size: var(--ad-fs-s); opacity: var(--ad-o2); }
    .toggle, .seg button, .text {
      all: unset; box-sizing: border-box; cursor: pointer; display: inline-flex; align-items: center; gap: 6px;
      padding: 6px 10px; border-radius: 10px; font-size: var(--ad-fs-s); background: rgba(var(--ad-on-surface), 0.07);
    }
    .toggle ha-icon, .text ha-icon { --mdc-icon-size: 18px; }
    .toggle[aria-pressed=true] { background: rgba(var(--ad-primary), 0.22); box-shadow: inset 0 0 0 1.5px rgba(var(--ad-primary), 0.6); font-weight: 600; }
    .toggle[disabled], .seg button[disabled] { cursor: default; opacity: 0.6; }
    .seg { display: inline-flex; gap: 2px; padding: 3px; border-radius: 12px; background: rgba(var(--ad-on-surface), 0.06); }
    .seg button { background: none; padding: 5px 10px; }
    .seg button[aria-pressed=true] { background: rgba(var(--ad-on-surface), 0.16); font-weight: 600; }
    .text { background: none; color: rgb(var(--ad-primary)); margin-left: auto; }
    .text:hover { background: rgba(var(--ad-primary), 0.1); }
    .dry { flex-basis: 100%; font-size: var(--ad-fs-s); color: rgb(var(--ad-warning)); }
    .toggle:focus-visible, .seg button:focus-visible, .text:focus-visible, .title:focus-visible, .resume:focus-visible {
      outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px;
    }

    /* The zones */
    .plans { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 360px), 1fr)); gap: 16px; align-items: start; }
    .plan { height: auto; padding: 14px 16px 12px; display: flex; flex-direction: column; gap: 10px; }
    .plan.off { opacity: 0.6; }
    .head { display: flex; align-items: center; gap: 10px; min-height: 32px; }
    .head .dot { width: 32px; height: 32px; flex-basis: 32px; }
    .title { all: unset; cursor: pointer; min-width: 0; font-size: var(--ad-fs-m); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .state { margin-left: auto; font-size: var(--ad-fs-s); opacity: var(--ad-o2); text-align: right; font-variant-numeric: tabular-nums; }
    .state.hold { opacity: 1; color: rgb(var(--ad-warning)); }

    .p-frost { --c: var(--ps-frost); }
    .p-eco { --c: var(--ps-eco); }
    .p-comfort { --c: var(--ps-comfort); }
    .p-boost { --c: var(--ps-boost); }
    .head .dot[class*=p-] { background: rgba(var(--c), 0.18); color: rgb(var(--c)); }

    .week { display: flex; flex-direction: column; gap: 2px; }
    .day { display: grid; grid-template-columns: 28px 1fr; align-items: center; gap: 10px; padding: 3px 0; }
    .day .d { font-size: var(--ad-fs-s); opacity: var(--ad-o2); }
    .day.today .d { opacity: 1; font-weight: 600; color: rgb(var(--ad-primary)); }
    .bar { position: relative; height: 16px; border-radius: 5px; overflow: hidden; background: rgba(var(--ad-on-surface), 0.07); }
    .bar .run { position: absolute; top: 0; bottom: 0; background: rgba(var(--c), 0.75); }
    .bar .run + .run { box-shadow: inset 1px 0 0 rgba(var(--ad-surface), 0.6); }
    /* The boost window over the plan */
    .bar .run.boosted { background: repeating-linear-gradient(135deg, rgba(var(--ps-boost), 0.85) 0 4px, rgba(var(--ps-boost), 0.45) 4px 8px); }
    .bar .now { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: rgb(var(--ad-on-surface)); }
    .axis { display: grid; grid-template-columns: 28px 1fr; gap: 10px; font-size: var(--ad-fs-xs); opacity: var(--ad-o3); font-variant-numeric: tabular-nums; }
    .axis .ticks { display: flex; justify-content: space-between; }

    .holds { display: flex; flex-direction: column; gap: 6px; padding-top: 8px; border-top: 1px solid rgba(var(--ad-on-surface), 0.08); }
    .holdrow { display: flex; align-items: center; gap: 8px; font-size: var(--ad-fs-s); }
    .holdrow .who { font-weight: 500; }
    .holdrow .why { opacity: var(--ad-o2); }
    .resume {
      all: unset; cursor: pointer; margin-left: auto; padding: 4px 8px; border-radius: 8px; white-space: nowrap;
      font-size: var(--ad-fs-s); color: rgb(var(--ad-primary));
    }
    .resume:hover { background: rgba(var(--ad-primary), 0.1); }

    .legend { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: var(--ad-fs-xs); opacity: var(--ad-o2); }
    .legend span { display: inline-flex; align-items: center; gap: 6px; }
    .legend i { width: 12px; height: 12px; border-radius: 3px; background: rgba(var(--c), 0.75); }
    .legend i.boosted { background: repeating-linear-gradient(135deg, rgba(var(--ps-boost), 0.85) 0 3px, rgba(var(--ps-boost), 0.45) 3px 6px); }
    .note { font-size: var(--ad-fs-s); opacity: var(--ad-o2); }
  `]

  getGridOptions() {
    return { columns: 'full', rows: 'auto' }
  }

  getCardSize() {
    return 8
  }

  protected watched() {
    const c = this.config!
    return [...c.zones, c.control, c.boost, c.presence].filter((id): id is string => !!id)
  }

  connectedCallback() {
    super.connectedCallback()
    // The line for now moves along
    this.minuteTimer = window.setInterval(() => this.requestUpdate(), 60_000)
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    window.clearInterval(this.minuteTimer)
    this.unsubscribe?.then(stop => stop()).catch(() => undefined)
    this.unsubscribe = undefined
  }

  protected updated() {
    if (this.unsubscribe || this.failed || !this.hass?.connection) return
    this.unsubscribe = this.hass.connection.subscribeMessage<PsState>(data => {
      this.data = data
      this.failed = false
    }, { type: `${PS_DOMAIN}/subscribe` })
    this.unsubscribe.catch(() => { this.failed = true; this.unsubscribe = undefined })
  }

  private get loc() {
    return this.hass!.locale?.language ?? this.hass!.language
  }

  private dayName(day: PsDay) {
    const date = new Date(MONDAY)
    date.setDate(date.getDate() + PS_DAYS.indexOf(day))
    return date.toLocaleDateString(this.loc, { weekday: 'short' }).replace(/\.$/, '')
  }

  private time(iso: string | null) {
    const at = iso ? Date.parse(iso) : NaN
    if (!Number.isFinite(at)) return undefined
    const date = new Date(at)
    const time = date.toLocaleTimeString(this.loc, { hour: '2-digit', minute: '2-digit' })
    return date.toDateString() === new Date().toDateString() ? time
      : `${date.toLocaleDateString(this.loc, { weekday: 'short' }).replace(/\.$/, '')} ${time}`
  }

  /** The integration's panel, where plans are changed */
  private openPanel() {
    history.pushState(null, '', PS_PANEL)
    window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }))
  }

  private resume(climate: string) {
    if (!this.canControl(climate)) return
    // The action takes the thermostat as a field, not as a target
    this.hass!.callService(PS_DOMAIN, 'resume', { entity_id: climate })
  }

  private renderControls() {
    const hass = this.hass!
    const { control, boost, presence } = this.config!
    const controlOn = control ? hass.states[control]?.state === 'on' : true
    const presenceState = presence ? hass.states[presence]?.state : undefined
    const switchChip = (id: string | undefined, label: Key, icon: string) => {
      const e = id ? hass.states[id] : undefined
      if (!e) return nothing
      const on = e.state === 'on'
      return html`<button class="toggle" aria-pressed=${on} ?disabled=${!this.canControl(id!)} @click=${() => this.toggle(e)}>
        <ha-icon icon=${icon}></ha-icon>${t(hass, label)}</button>`
    }
    return html`<section class="card controls">
      ${switchChip(control, 'ps.control', 'mdi:radiator')}
      ${switchChip(boost, 'ps.boost', 'mdi:fire')}
      ${presence && presenceState ? html`<span class="group"><span class="k">${t(hass, 'ps.presence')}</span>
        <span class="seg" role="group" aria-label=${t(hass, 'ps.presence')}>
          ${PRESENCE.map(mode => html`<button aria-pressed=${presenceState === mode} ?disabled=${!this.canControl(presence)}
            @click=${() => presenceState !== mode && this.call('select', 'select_option', presence, { option: mode })}>
            ${t(hass, `ps.presence_${mode}` as Key)}</button>`)}
        </span></span>` : nothing}
      ${hass.user?.is_admin ? html`<button class="text" @click=${() => this.openPanel()}><ha-icon icon="mdi:pencil"></ha-icon>${t(hass, 'ps.edit')}</button>` : nothing}
      ${controlOn ? nothing : html`<span class="dry">${t(hass, 'ps.dry_run')}</span>`}
    </section>`
  }

  private renderWeek(zone: PsZone) {
    const boost = this.data!.boost
    const now = new Date()
    const today = psDayOf(now)
    const nowMinutes = now.getHours() * 60 + now.getMinutes()
    return html`<div class="week">${PS_DAYS.map(day => {
      const boostWindow = zone.boost && boost.enabled ? boost.week[day] ?? [] : []
      const runs = effectiveRuns(zone.week[day], boostWindow)
      const label = `${this.dayName(day)}: ${runs.map(r => `${t(this.hass, `preset.${r.preset}` as Key)} ${hm(r.from)}–${hm(r.to)}`).join(', ')}`
      return html`<div class="day ${day === today ? 'today' : ''}" role="img" aria-label=${label}>
        <span class="d">${this.dayName(day)}</span>
        <span class="bar">
          ${runs.map(r => html`<span class="run p-${r.preset} ${r.boosted ? 'boosted' : ''}"
            style="left:${(r.from / DAY_MINUTES) * 100}%;width:${((r.to - r.from) / DAY_MINUTES) * 100}%"></span>`)}
          ${day === today ? html`<span class="now" style="left:${(nowMinutes / DAY_MINUTES) * 100}%"></span>` : nothing}
        </span>
      </div>`
    })}</div>
    <div class="axis"><span></span><span class="ticks">${[0, 6, 12, 18, 24].map(h => html`<span>${h}</span>`)}</span></div>`
  }

  private renderHolds(zone: PsZone) {
    const holds = zone.thermostats
      .map(id => this.data!.thermostats[id])
      .filter((th): th is PsThermostat => !!th && (th.hold === 'manual' || th.hold === 'kept'))
    if (!holds.length) return nothing
    const hass = this.hass!
    return html`<div class="holds">${holds.map(th => {
      const e = hass.states[th.entity_id]
      const until = th.hold === 'manual' ? this.time(th.until) : undefined
      const why = th.hold === 'kept' ? t(hass, 'ps.kept') : until ? t(hass, 'ps.manual_until', { time: until }) : t(hass, 'ps.manual')
      return html`<div class="holdrow">
        <span class="who">${e ? shortName(entityName(e), zone.name) : th.entity_id}</span>
        <span class="why">${why}</span>
        ${this.canControl(th.entity_id) ? html`<button class="resume" @click=${() => this.resume(th.entity_id)}>${t(hass, 'ps.resume')}</button>` : nothing}
      </div>`
    })}</div>`
  }

  /** The zone sensor of a zone: the one naming the same thermostats */
  private sensorOf(zone: PsZone) {
    return this.config!.zones.find(id => {
      const list = this.hass!.states[id]?.attributes.thermostats
      return Array.isArray(list) && list.length === zone.thermostats.length && list.every((c: string) => zone.thermostats.includes(c))
    })
  }

  private renderZone(zone: PsZone) {
    const hass = this.hass!
    const sensor = this.sensorOf(zone)
    const status = sensor ? zoneStatus(hass, sensor) : { text: '' }
    const text = zone.enabled ? status.text : t(hass, 'ps.zone_off')
    return html`<section class="card plan ${zone.enabled ? '' : 'off'}">
      <div class="head">
        <span class="dot ${status.preset ? `p-${status.preset}` : ''}"><ha-icon icon=${zone.icon ?? 'mdi:radiator'}></ha-icon></span>
        <button class="title" @click=${() => sensor && this.moreInfo(sensor)}>${zone.name}</button>
        <span class="state ${zone.enabled && status.hold ? 'hold' : ''}">${text}</span>
      </div>
      ${this.renderWeek(zone)}
      ${this.renderHolds(zone)}
    </section>`
  }

  protected render() {
    const hass = this.hass!
    return html`<div class="wrap">
      ${this.renderControls()}
      ${this.data ? html`
        <div class="plans">${this.data.zones.map(z => this.renderZone(z))}</div>
        <div class="legend">
          ${PS_PRESETS.map(p => html`<span><i class="p-${p}"></i>${t(hass, `preset.${p}` as Key)}</span>`)}
          <span><i class="boosted"></i>${t(hass, 'ps.boost')}</span>
        </div>
      ` : html`<span class="note">${t(hass, this.failed ? 'ps.failed' : 'sched.loading')}</span>`}
    </div>`
  }
}

/** 450 → 07:30 */
function hm(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}
