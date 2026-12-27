// One room on the climate page, compact: the head with what the thermostat does (or that a window is open), the
// measured value large with the room's humidity, the target with −/+, the cold-to-warm scale and the presets.
// What only matters when setting things up (regulation, trend, the follow switch, every other reading) folds away
// under "Details"; each device remembers which rooms it keeps open. A room without a thermostat shows its main
// temperature instead. As a row, the room fits in one line of the list view.
import { css, html, nothing } from 'lit'
import { BaseCard, type BaseConfig } from './base'
import { t, type Key } from '../i18n'
import { roomSummary, type Reading } from '../model'
import { scheduleStatus } from '../schedules'
import { PS_DOMAIN, zoneStatus } from '../preset-schedule'
import { domainOf, entityIcon, entityName, hvacColor, isUnavailable, shortName } from '../presentation'
import { materials } from '../styles/materials'
import { tokens } from '../styles/tokens'
import { beneath, climateAction, vthermOf, type Vtherm } from '../vtherm'
import type { HassEntity } from '../types'

interface ClimateRoomConfig extends BaseConfig {
  area: string
  /** Thermostats and readings of the room, as the climate page picked them */
  entities: string[]
  /** Room page to open from the name */
  path?: string
  /** Heating plans that belong to the room */
  schedules?: string[]
  /** The Preset Heating Schedule zone (its sensor) that switches the room's thermostats */
  zone?: string
  /** The room's window contacts: one open says so in the head */
  windows?: string[]
  /** One line of the list instead of the card */
  variant?: 'card' | 'row'
}

/** Rooms whose details are open, per device */
const OPEN_KEY = 'ad-climate-details'
const readOpen = (): string[] => {
  try { return JSON.parse(localStorage.getItem(OPEN_KEY) ?? '[]') as string[] } catch { return [] }
}

const HVAC_ACTIONS = ['heating', 'cooling', 'drying', 'fan', 'idle', 'off', 'requested']
/** Presets with a name of our own; others take HA's translation */
const PRESETS = ['frost', 'eco', 'comfort', 'boost', 'away', 'home', 'sleep', 'activity']

/** Taps on −/+ are collected and sent as one set_temperature after this pause. */
const SEND_DELAY = 700

/** °C and °F show as a bare degree sign, like on the thermostats. */
const degree = (unit: string) => (/^°[CF]$/.test(unit) ? '°' : unit)

export class AdClimateRoom extends BaseCard<ClimateRoomConfig> {
  static properties = { ...BaseCard.properties, pending: { state: true }, pendingPreset: { state: true }, open: { state: true } }
  /** The details are unfolded */
  open = false
  /** Targets tapped in but not yet confirmed by HA, per thermostat */
  pending = new Map<string, number>()
  /** Presets tapped but not yet confirmed by HA, per thermostat */
  pendingPreset = new Map<string, string>()
  private timers = new Map<string, number>()

  static styles = [tokens, materials, css`
    :host { display: block; height: 100%; container-type: inline-size; }
    .card { display: flex; flex-direction: column; padding: 16px 16px 12px; }

    .head { display: flex; align-items: center; gap: 8px; min-height: 28px; }
    .room {
      all: unset; display: inline-flex; align-items: center; gap: 8px; min-width: 0; cursor: pointer;
      font-size: var(--ad-fs-m); font-weight: 500;
    }
    .room ha-icon { --mdc-icon-size: 18px; opacity: var(--ad-o2); }
    .room .chev { --mdc-icon-size: 16px; opacity: 0.4; }
    .room span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .room:focus-visible, .now:focus-visible, .reading:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; border-radius: 6px; }
    .mode { margin-left: auto; font-size: var(--ad-fs-s); opacity: var(--ad-o2); white-space: nowrap; }
    .mode.warning { color: rgb(var(--ad-warning)); opacity: 1; }
    .mode.info { color: rgb(var(--ad-info)); opacity: 1; }
    .mode.error { color: rgb(var(--ad-error)); opacity: 1; }

    /* The thermostat: the room's one large number with its humidity on the left, the target on the right. Content sits at
       the top, so cards in a row line up whatever their height. */
    .dial { display: flex; flex-direction: column; padding: 10px 0 2px; }
    .dial + .dial { border-top: 1px solid rgba(var(--ad-on-surface), 0.06); margin-top: 8px; }
    .dial .label { font-size: var(--ad-fs-s); opacity: var(--ad-o2); margin-bottom: 4px; }
    .main { display: flex; align-items: center; gap: 12px; }
    /* The temperature with the humidity beneath, so the target fits beside them on a narrow card */
    .reads { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; min-width: 0; }
    .main .set { margin: 0 0 0 auto; }
    .hum {
      all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 2px; font-size: var(--ad-fs-s);
      font-variant-numeric: tabular-nums; opacity: var(--ad-o2); white-space: nowrap;
    }
    .hum ha-icon { --mdc-icon-size: 16px; }
    .hum small { margin-left: 1px; }
    .hum:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; border-radius: 6px; }
    .mode { display: inline-flex; align-items: center; gap: 4px; }
    .mode ha-icon { --mdc-icon-size: 16px; }
    .more {
      all: unset; cursor: pointer; flex: none; width: 32px; height: 32px; margin: -4px -6px -4px 0; border-radius: 50%; display: grid; place-items: center;
      opacity: var(--ad-o2); transition: background 0.2s ease, opacity 0.2s ease;
    }
    .more:hover { background: rgba(var(--ad-on-surface), 0.08); opacity: 1; }
    .more:focus-visible { outline: 2px solid rgb(var(--ad-primary)); }
    .more ha-icon { --mdc-icon-size: 20px; transition: transform 0.2s ease; }
    .more[aria-expanded=true] ha-icon { transform: rotate(180deg); }
    @media (prefers-reduced-motion: reduce) { .more ha-icon { transition: none; } }

    /* One line of the list: room, status, temperature, humidity, target, preset */
    .row {
      /* Fixed widths for all but the names: each row is its own grid, and the columns must still line up */
      display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) 64px 64px 156px 132px; align-items: center; gap: 12px;
      min-height: 52px; padding: 4px 12px; border-radius: 14px;
    }
    .row .room { font-size: var(--ad-fs-m); }
    .row .mode { margin: 0; }
    .row .cur { all: unset; cursor: pointer; font-size: var(--ad-fs-l); font-weight: 400; font-variant-numeric: tabular-nums; text-align: right; }
    .row .cur small { font-size: var(--ad-fs-s); opacity: var(--ad-o2); }
    .row .cur:focus-visible { outline: 2px solid rgb(var(--ad-primary)); border-radius: 6px; }
    .row .set { margin: 0; justify-content: center; }
    .preset {
      font: inherit; font-size: var(--ad-fs-s); color: inherit; min-height: 36px; padding: 0 8px; border-radius: 10px; min-width: 0;
      border: 1px solid rgba(var(--ad-on-surface), 0.12); background: rgba(var(--ad-on-surface), 0.06);
    }
    .preset option { color: #111; }
    @container (max-width: 620px) {
      .row { grid-template-columns: minmax(0, 1fr) 56px 120px; gap: 8px; padding: 6px 8px; }
      .row .mode, .row .humcol, .row .preset, .row .presetcol, .row .target > span { display: none; }
      .row.alert .room span { color: rgb(var(--ad-warning)); }
    }
    .now {
      all: unset; cursor: pointer; font-size: var(--ad-fs-2xl); font-weight: 300; letter-spacing: -0.03em; line-height: 1;
      font-variant-numeric: tabular-nums;
    }
    .now small { font-size: var(--ad-fs-l); margin-left: 2px; opacity: var(--ad-o2); vertical-align: top; }
    .set { display: flex; align-items: center; gap: 10px; }
    .target { min-width: 64px; text-align: center; font-size: var(--ad-fs-m); font-variant-numeric: tabular-nums; }
    .target span { opacity: var(--ad-o2); }
    .target b { font-weight: 500; }
    .target.pending b { opacity: 0.55; }
    .track { position: relative; align-self: stretch; height: 20px; margin-top: 8px; }
    .track .scale { bottom: 4px; border-radius: 2px; }
    /* While heating or cooling, the dot and the stretch to the target light up: the only color on the card */
    .scale .run { position: absolute; top: 0; bottom: 0; border-radius: 2px; }
    .scale .run.warning, .scale.warning .now { background: rgb(var(--ad-warning)); }
    .scale .run.info, .scale.info .now { background: rgb(var(--ad-info)); }

    /* Every other reading of the room */
    .readings { display: flex; flex-direction: column; margin-top: 8px; border-top: 1px solid rgba(var(--ad-on-surface), 0.06); padding-top: 4px; }
    .reading {
      all: unset; display: flex; align-items: center; gap: 10px; padding: 8px 0; cursor: pointer; font-size: var(--ad-fs-m);
    }
    .reading ha-icon { --mdc-icon-size: 18px; opacity: var(--ad-o2); flex: 0 0 auto; }
    .reading .n { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; opacity: var(--ad-o2); }
    .reading .v { font-variant-numeric: tabular-nums; font-weight: 500; white-space: nowrap; }
    .reading .v small { font-weight: 400; opacity: var(--ad-o2); margin-left: 2px; }
    .reading.off { opacity: 0.45; }
    .reading.schedule .v { font-weight: 400; }
    .reading.schedule.on .v { color: rgb(var(--ad-warning)); font-weight: 500; }
    .zone { display: contents; }
    /* The plan's line says it all: "Eco bis 19:00, dann Komfort", wrapping on a narrow card */
    .reading.plan .n { opacity: 1; white-space: normal; font-size: var(--ad-fs-s); }
    .reading.plan.held .n { color: rgb(var(--ad-warning)); font-weight: 500; }
    .resume {
      all: unset; cursor: pointer; align-self: flex-end; padding: 4px 8px; border-radius: 8px; font-size: var(--ad-fs-s); color: rgb(var(--ad-primary));
    }
    .resume:hover { background: rgba(var(--ad-primary), 0.1); }
    .resume:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
    .reading.alert .v, .reading.alert ha-icon { color: rgb(var(--ad-warning)); opacity: 1; }
    .reading.toggle[disabled] { cursor: default; }
    .reading.toggle.waiting .switch { opacity: 0.55; }
    .switch { position: relative; flex: none; width: 36px; height: 20px; border-radius: 10px; background: rgba(var(--ad-on-surface), 0.18); transition: background 0.2s ease; }
    .switch::after { content: ''; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: transform 0.2s ease; }
    .reading[aria-checked=true] .switch { background: rgb(var(--ad-primary)); }
    .reading[aria-checked=true] .switch::after { transform: translateX(16px); }

    /* Versatile Thermostat presets: the active one stands out without a color of its own, heating keeps the only color */
    .presets { display: flex; gap: 2px; align-self: stretch; margin-top: 12px; padding: 3px; border-radius: 12px; background: rgba(var(--ad-on-surface), 0.06); }
    .presets button {
      all: unset; flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 1px;
      padding: 5px 2px; border-radius: 9px; cursor: pointer; opacity: var(--ad-o2); line-height: 1.2;
    }
    .presets button span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--ad-fs-s); }
    .presets button small { font-size: var(--ad-fs-xs); opacity: 0.8; font-variant-numeric: tabular-nums; }
    .presets button[aria-pressed=true] { background: rgba(var(--ad-on-surface), 0.16); opacity: 1; font-weight: 600; }
    .presets button:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 1px; }
  `]

  getGridOptions() {
    return { columns: 12, rows: 'auto', min_columns: 6 }
  }

  getCardSize() {
    return 4
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    for (const timer of this.timers.values()) window.clearTimeout(timer)
    this.timers.clear()
  }

  protected watched() {
    // The follow switch of a Versatile Thermostat is no entity of the room list, but shows on the card
    const follow = this.thermostats.map(c => vthermOf(this.hass!, c)?.follow).filter((id): id is string => !!id)
    return [...this.config!.entities, ...(this.config!.schedules ?? []), ...(this.config!.zone ? [this.config!.zone] : []), ...(this.config!.windows ?? []), ...follow, ...this.thermostats.flatMap(beneath)]
  }

  setConfig(config: ClimateRoomConfig) {
    super.setConfig(config)
    this.open = readOpen().includes(config.area)
  }

  private toggleDetails() {
    this.open = !this.open
    try {
      const rooms = readOpen().filter(a => a !== this.config!.area)
      localStorage.setItem(OPEN_KEY, JSON.stringify(this.open ? [...rooms, this.config!.area] : rooms))
    } catch { /* private window: open for now only */ }
  }

  /** A window contact of the room is open, or a Versatile Thermostat says so */
  private windowOpen(vt?: Vtherm) {
    return vt?.window === 'open' || (this.config!.windows ?? []).some(id => this.hass!.states[id]?.state === 'on')
  }

  private get entities() {
    return this.config!.entities.map(id => this.hass!.states[id]).filter((e): e is HassEntity => !!e)
  }

  private get thermostats() {
    return this.entities.filter(e => domainOf(e.entity_id) === 'climate')
  }

  protected willUpdate() {
    super.willUpdate()
    // HA caught up with a tapped target or preset
    for (const [id, value] of this.pending) {
      if (!this.timers.has(id) && this.hass!.states[id]?.attributes.temperature === value) this.pending.delete(id)
    }
    for (const [id, mode] of this.pendingPreset) {
      if (this.hass!.states[id]?.attributes.preset_mode === mode) this.pendingPreset.delete(id)
    }
  }

  private setPreset(climate: HassEntity, mode: string) {
    const id = climate.entity_id
    this.pendingPreset = new Map(this.pendingPreset).set(id, mode)
    Promise.resolve(this.call('climate', 'set_preset_mode', id, { preset_mode: mode })).catch(() => {
      this.pendingPreset.delete(id)
      this.requestUpdate()
    })
  }

  private presetLabel(climate: HassEntity, mode: string) {
    return PRESETS.includes(mode) ? t(this.hass, `preset.${mode}` as Key) : this.hass!.formatEntityAttributeValue?.(climate, 'preset_mode', mode) ?? mode
  }

  private nudge(climate: HassEntity, direction: number) {
    const a = climate.attributes
    const id = climate.entity_id
    const step = (a.target_temp_step as number | undefined) ?? 0.5
    const base = this.pending.get(id) ?? (a.temperature as number)
    const next = Math.min(a.max_temp ?? Infinity, Math.max(a.min_temp ?? -Infinity, Math.round((base + direction * step) / step) * step))
    this.pending = new Map(this.pending).set(id, next)
    window.clearTimeout(this.timers.get(id))
    this.timers.set(id, window.setTimeout(() => {
      this.timers.delete(id)
      Promise.resolve(this.call('climate', 'set_temperature', id, { temperature: next })).catch(() => {
        this.pending.delete(id)
        this.requestUpdate()
      })
    }, SEND_DELAY))
  }

  private action(climate: HassEntity) {
    const action = climateAction(this.hass!, climate)
    const color = hvacColor(action === 'heating' ? 'heat' : action === 'cooling' ? 'cool' : action)
    const label = HVAC_ACTIONS.includes(action) ? t(this.hass, `hvac.${action}` as Key) : this.hass!.formatEntityState?.(climate) ?? action
    return { color, label }
  }

  /** The head: a stopped Versatile Thermostat says why, otherwise what the thermostat does */
  private status(climate: HassEntity | undefined, vt?: Vtherm) {
    if (vt?.safety) return { color: 'error', label: t(this.hass, 'vt.safety') }
    if (this.windowOpen(vt)) return { color: 'warning', label: t(this.hass, 'window_open') }
    return climate ? this.action(climate) : undefined
  }

  private renderPresets(climate: HassEntity, vt: Vtherm) {
    const id = climate.entity_id
    const active = this.pendingPreset.get(id) ?? vt.preset
    return html`<div class="presets" role="group" aria-label=${t(this.hass, 'vt.presets')}>
      ${vt.presets.map(p => html`<button aria-pressed=${p.mode === active} @click=${() => p.mode !== active && this.setPreset(climate, p.mode)}>
        <span>${this.presetLabel(climate, p.mode)}</span>
        ${p.temp !== undefined ? html`<small>${this.number(p.temp, Number.isInteger(p.temp) ? 0 : 1)}°</small>` : nothing}
      </button>`)}
    </div>`
  }

  /** What a Versatile Thermostat adds beneath the dial: window, regulation or valve opening, trend and the follow switch */
  private renderVtherm(climate: HassEntity, vt: Vtherm) {
    const follow = vt.follow ? this.hass!.states[vt.follow] : undefined
    const slope = vt.slope
    const sign = slope === undefined ? '' : slope > 0.05 ? '+' : slope < -0.05 ? '−' : '±'
    const trendIcon = !sign || sign === '±' ? 'mdi:trending-neutral' : sign === '+' ? 'mdi:trending-up' : 'mdi:trending-down'
    const open = vt.window === 'open'
    const followOn = follow?.state === 'on'
    const canFollow = !!follow && !isUnavailable(follow) && this.canControl(follow.entity_id)
    return html`
      ${vt.window ? html`<button class="reading ${open ? 'alert' : ''}" @click=${() => this.moreInfo(climate.entity_id)}>
        <ha-icon icon=${open ? 'mdi:window-open-variant' : 'mdi:window-closed-variant'}></ha-icon>
        <span class="n">${t(this.hass, 'vt.window')}</span>
        <span class="v">${t(this.hass, open ? 'open' : 'closed')}</span>
      </button>` : nothing}
      ${vt.regulated !== undefined ? html`<button class="reading" title=${t(this.hass, 'vt.regulated_hint')} @click=${() => this.moreInfo(climate.entity_id)}>
        <ha-icon icon="mdi:valve"></ha-icon>
        <span class="n">${t(this.hass, 'vt.regulated')}</span>
        <span class="v">${this.number(vt.regulated, Number.isInteger(vt.regulated) ? 0 : 1)}<small>°</small></span>
      </button>` : nothing}
      ${vt.valve !== undefined ? html`<button class="reading" title=${t(this.hass, 'vt.valve_hint')} @click=${() => this.moreInfo(climate.entity_id)}>
        <ha-icon icon=${vt.valve > 0 ? 'mdi:valve-open' : 'mdi:valve-closed'}></ha-icon>
        <span class="n">${t(this.hass, 'vt.valve')}</span>
        <span class="v">${this.number(vt.valve, 0)}<small>%</small></span>
      </button>` : nothing}
      ${slope !== undefined ? html`<button class="reading" @click=${() => this.moreInfo(climate.entity_id)}>
        <ha-icon icon=${trendIcon}></ha-icon>
        <span class="n">${t(this.hass, 'vt.slope')}</span>
        <span class="v">${sign}${this.number(Math.abs(slope))}<small>°/h</small></span>
      </button>` : nothing}
      ${follow ? html`<button class="reading toggle ${this.waiting(follow.entity_id) ? 'waiting' : ''}" role="switch" aria-checked=${followOn}
          ?disabled=${!canFollow} title=${t(this.hass, 'vt.follow_hint')} @click=${() => canFollow && this.toggle(follow)}>
        <ha-icon icon="mdi:sync"></ha-icon>
        <span class="n">${t(this.hass, 'vt.follow')}</span>
        <span class="switch" aria-hidden="true"></span>
      </button>` : nothing}`
  }

  private renderDial(climate: HassEntity, label?: string, vt?: Vtherm, humidity?: Reading) {
    const a = climate.attributes
    const id = climate.entity_id
    const current = a.current_temperature as number | undefined
    const pending = this.pending.get(id)
    const target = pending ?? (a.temperature as number | undefined)
    const min = (a.min_temp as number | undefined) ?? 7
    const max = (a.max_temp as number | undefined) ?? 30
    const { color } = this.action(climate)
    const adjustable = target !== undefined && !isUnavailable(climate) && this.canControl(id)
    const targetText = target !== undefined ? `${this.number(target, Number.isInteger(target) ? 0 : 1)}°` : '–'
    return html`<div class="dial">
      ${label ? html`<span class="label">${label}</span>` : nothing}
      <div class="main">
        <div class="reads">
          <button class="now" aria-label="${entityName(climate)}: ${this.number(current)}°" @click=${() => this.moreInfo(id)}>
            ${this.number(current)}<small>°</small></button>
          ${humidity ? this.renderHumidity(humidity) : nothing}
        </div>
        ${this.renderTarget(climate, adjustable, pending, targetText)}
      </div>
      ${current !== undefined ? this.renderScale(current, min, max, target, color === 'warning' || color === 'info' ? color : undefined) : nothing}
      ${vt?.presets.length && adjustable ? this.renderPresets(climate, vt) : nothing}
    </div>`
  }

  private renderTarget(climate: HassEntity, adjustable: boolean, pending: number | undefined, text: string) {
    return html`<div class="set">
      ${adjustable ? html`<button class="btn" aria-label="−" @click=${() => this.nudge(climate, -1)}><ha-icon icon="mdi:minus"></ha-icon></button>` : nothing}
      <span class="target ${pending !== undefined ? 'pending' : ''}"><span>${t(this.hass, 'target')}</span> <b>${text}</b></span>
      ${adjustable ? html`<button class="btn" aria-label="+" @click=${() => this.nudge(climate, 1)}><ha-icon icon="mdi:plus"></ha-icon></button>` : nothing}
    </div>`
  }

  /** The room's humidity beside the temperature, a tap opens its sensor */
  private renderHumidity(humidity: Reading) {
    return html`<button class="hum" @click=${() => this.moreInfo(humidity.entity.entity_id)}>
      <ha-icon icon="mdi:water-percent"></ha-icon>${this.number(humidity.value, 0)}<small>%</small></button>`
  }

  /** The cold-to-warm scale: a dot for the measured value, a tick for the target, and while heating or cooling the stretch between them in that color. */
  private renderScale(current: number, min: number, max: number, target?: number, run?: string) {
    const at = (v: number) => Math.min(100, Math.max(0, ((v - min) / (max - min)) * 100))
    const now = at(current)
    const goal = at(target ?? current)
    return html`<div class="track"><div class="scale ${run ?? ''}" style="--now:${now}%;--goal:${goal}%">
      ${run ? html`<span class="run ${run}" style="left:${Math.min(now, goal)}%;width:${Math.abs(goal - now)}%"></span>` : nothing}
      <span class="now"></span>${target !== undefined ? html`<span class="goal"></span>` : nothing}
    </div></div>`
  }

  /** Without a thermostat the room's main temperature takes the middle, read only, on the same scale. */
  private renderMain(entity: HassEntity, humidity?: Reading) {
    const { value, unit: own } = this.value(entity)
    const current = Number(entity.state)
    const [min, max] = own === '°F' ? [45, 86] : [7, 30]
    return html`<div class="dial">
      <div class="main"><div class="reads">
        <button class="now" aria-label="${entityName(entity)}: ${value} ${own}" @click=${() => this.moreInfo(entity.entity_id)}>
          ${value}<small>${degree(own)}</small></button>
        ${humidity ? this.renderHumidity(humidity) : nothing}
      </div></div>
      ${/^°[CF]$/.test(own) && Number.isFinite(current) ? this.renderScale(current, min, max) : nothing}
    </div>`
  }

  private renderReading(entity: HassEntity, areaName?: string) {
    const off = isUnavailable(entity)
    const domain = domainOf(entity.entity_id)
    const reading = domain === 'sensor' ? this.value(entity) : { value: this.hass!.formatEntityState?.(entity) ?? entity.state, unit: '' }
    const { value } = reading
    const unit = degree(reading.unit)
    const name = shortName(entityName(entity), areaName)
    return html`<button class="reading ${off ? 'off' : ''}" title=${entityName(entity)} @click=${() => this.moreInfo(entity.entity_id)}>
      <ha-icon icon=${entityIcon(entity)}></ha-icon>
      <span class="n">${name}</span>
      <span class="v">${off ? '–' : value}${!off && unit ? html`<small>${unit}</small>` : nothing}</span>
    </button>`
  }

  /** A plan of the room: when it switches next */
  private renderSchedule(id: string, areaName?: string) {
    const entity = this.hass!.states[id]
    if (!entity) return nothing
    const status = scheduleStatus(this.hass!, id)
    return html`<button class="reading schedule ${status.on ? 'on' : ''}" title=${entityName(entity)} @click=${() => this.moreInfo(id)}>
      <ha-icon icon=${String(entity.attributes.icon ?? 'mdi:calendar-clock')}></ha-icon>
      <span class="n">${shortName(entityName(entity), areaName)}</span>
      <span class="v">${status.text}</span>
    </button>`
  }

  /** The room's heating schedule zone: what it does until when, or that a thermostat here was turned by hand */
  private renderZone(id: string, thermostats: string[]) {
    const entity = this.hass!.states[id]
    if (!entity) return nothing
    const status = zoneStatus(this.hass!, id, thermostats)
    const held = thermostats.filter(c => {
      const list = entity.attributes[status.hold ?? ''] as string[] | undefined
      return Array.isArray(list) && list.includes(c) && this.canControl(c)
    })
    return html`<div class="zone">
      <button class="reading plan ${status.hold ? 'held' : ''}" title=${`${t(this.hass, 'ps.heading')}: ${entityName(entity)}`} @click=${() => this.moreInfo(id)}>
        <ha-icon icon="mdi:radiator"></ha-icon>
        <span class="n">${status.text}</span>
      </button>
      ${held.length ? html`<button class="resume" @click=${() => held.forEach(c => this.hass!.callService(PS_DOMAIN, 'resume', { entity_id: c }))}>
        ${t(this.hass, 'ps.resume')}</button>` : nothing}
    </div>`
  }

  protected render() {
    const area = this.hass!.areas[this.config!.area]
    const entities = this.entities
    const thermostats = entities.filter(e => domainOf(e.entity_id) === 'climate')
    const vtherms = new Map(thermostats.map(c => [c.entity_id, vthermOf(this.hass!, c)]))
    // A Versatile Thermostat's own sensors (EMA, regulated, energy) show as its rows, not as room readings
    const vthermDevices = new Set([...vtherms.values()].map(vt => vt?.device).filter(Boolean))
    const summary = roomSummary(entities, area, this.hass!.states)
    // The middle: the thermostats, or the room's temperature sensor when there is none
    const main = thermostats.length ? undefined : summary.temperature?.entity
    // The room's humidity sits beside the temperature; a thermostat's own reading isn't a sensor to list again
    const humidity = summary.humidity
    const shown = new Set([main, summary.temperature?.entity, humidity?.entity].filter(Boolean))
    const readings = entities.filter(e => domainOf(e.entity_id) !== 'climate' && !shown.has(e) &&
      !vthermDevices.has(this.hass!.entities[e.entity_id]?.device_id ?? undefined))
    const first = thermostats[0]
    const firstVt = first ? vtherms.get(first.entity_id) : undefined
    // The head says what the room's thermostat does, or what stops it; a window open shows with several thermostats too
    const head = thermostats.length === 1 ? this.status(first, firstVt) : this.windowOpen() ? this.status(undefined) : undefined
    const plans = this.config!.schedules ?? []
    const vthermRows = thermostats.map(c => { const vt = vtherms.get(c.entity_id); return vt ? this.renderVtherm(c, vt) : nothing })
    const hasVthermRows = [...vtherms.values()].some(vt => vt && (vt.window || vt.regulated !== undefined || vt.valve !== undefined || vt.slope !== undefined || vt.follow))
    const hasDetails = readings.length > 0 || hasVthermRows
    if (this.config!.variant === 'row') return this.renderRow(area?.name, first, main, humidity, head, firstVt)
    const path = this.config!.path
    return html`<div class="card">
      <div class="head">
        <button class="room" ?disabled=${!path} @click=${() => path && this.navigate(path)}>
          ${area?.icon ? html`<ha-icon icon=${area.icon}></ha-icon>` : nothing}
          <span>${area?.name ?? this.config!.area}</span>
          ${path ? html`<ha-icon class="chev" icon="mdi:chevron-right"></ha-icon>` : nothing}
        </button>
        ${head ? html`<span class="mode ${head.color}">${head.color === 'warning' && this.windowOpen(firstVt)
          ? html`<ha-icon icon="mdi:window-open-variant"></ha-icon>` : nothing}${head.label}</span>` : html`<span class="mode"></span>`}
        ${hasDetails ? html`<button class="more" aria-expanded=${this.open} aria-label=${t(this.hass, 'climate.details')} title=${t(this.hass, 'climate.details')}
          @click=${() => this.toggleDetails()}><ha-icon icon="mdi:chevron-down"></ha-icon></button>` : nothing}
      </div>
      ${thermostats.map((c, i) => this.renderDial(c, thermostats.length > 1 ? shortName(entityName(c), area?.name) : undefined, vtherms.get(c.entity_id), i === 0 ? humidity : undefined))}
      ${main ? this.renderMain(main, humidity) : nothing}
      ${plans.length ? html`<div class="readings">${plans.map(id => this.renderSchedule(id, area?.name))}</div>` : nothing}
      ${this.config!.zone ? html`<div class="readings">${this.renderZone(this.config!.zone, thermostats.map(c => c.entity_id))}</div>` : nothing}
      ${hasDetails && this.open ? html`<div class="readings details">
        ${vthermRows}${readings.map(e => this.renderReading(e, area?.name))}
      </div>` : nothing}
    </div>`
  }

  /** One line of the list: room, what it does, the temperature with humidity, the target with −/+ and the preset */
  private renderRow(name: string | undefined, climate: HassEntity | undefined, main: HassEntity | undefined, humidity: Reading | undefined,
    head: { color: string; label: string } | undefined, vt: Vtherm | undefined) {
    const path = this.config!.path
    const current = climate ? climate.attributes.current_temperature as number | undefined : main ? Number(main.state) : undefined
    const pending = climate ? this.pending.get(climate.entity_id) : undefined
    const target = pending ?? (climate?.attributes.temperature as number | undefined)
    const adjustable = !!climate && target !== undefined && !isUnavailable(climate) && this.canControl(climate.entity_id)
    const preset = climate ? this.pendingPreset.get(climate.entity_id) ?? vt?.preset : undefined
    // On a phone only the name is left to say that something is wrong: a window open or the safety mode
    const alert = this.windowOpen(vt) || !!vt?.safety
    return html`<div class="row ${alert ? 'alert' : ''}">
      <button class="room" ?disabled=${!path} @click=${() => path && this.navigate(path)}><span>${name ?? this.config!.area}</span></button>
      <span class="mode ${head?.color ?? ''}">${head?.color === 'warning' && this.windowOpen(vt) ? html`<ha-icon icon="mdi:window-open-variant"></ha-icon>` : nothing}${head?.label ?? ''}</span>
      <button class="cur" @click=${() => (climate ?? main) && this.moreInfo((climate ?? main)!.entity_id)}>
        ${current !== undefined && Number.isFinite(current) ? html`${this.number(current)}<small>°</small>` : '–'}</button>
      <span class="humcol">${humidity ? this.renderHumidity(humidity) : nothing}</span>
      ${climate ? this.renderTarget(climate, adjustable, pending, target !== undefined ? `${this.number(target, Number.isInteger(target) ? 0 : 1)}°` : '–') : html`<span></span>`}
      ${climate && vt?.presets.length && adjustable ? html`<select class="preset" aria-label=${t(this.hass, 'vt.presets')}
          @change=${(e: Event) => this.setPreset(climate, (e.target as HTMLSelectElement).value)}>
          ${preset ? nothing : html`<option value="" selected>–</option>`}
          ${vt.presets.map(p => html`<option value=${p.mode} ?selected=${p.mode === preset}>${this.presetLabel(climate, p.mode)}${p.temp !== undefined ? ` · ${this.number(p.temp, Number.isInteger(p.temp) ? 0 : 1)}°` : ''}</option>`)}
        </select>` : html`<span class="presetcol"></span>`}
    </div>`
  }
}
