// A thermostat up close, in the dashboard's window in place of HA's dialog: an arc from cold to warm like the
// scale on a radiator knob, a white knob on the target and a small mark where the room is now. In the middle the
// target, large, with what the thermostat does above it and the room's temperature and humidity beneath.
// Dragging along the arc, the arrow keys or −/+ set the target; beneath, the modes and presets it offers.
// After the thermostat in Phenomenon Studio's "Sentry" shot on Dribbble.
import { css, html, nothing, svg, type PropertyValues } from 'lit'
import { BaseCard, type BaseConfig } from './base'
import { t, type Key } from '../i18n'
import { entityAreaId } from '../model'
import { HVAC_ICONS, deviceClassOf, hvacColor, isUnavailable } from '../presentation'
import { tokens } from '../styles/tokens'
import { beneath, climateAction } from '../vtherm'
import type { HassEntity } from '../types'

interface ClimateDetailConfig extends BaseConfig {
  entity: string
}

/** The arc leaves a gap at the bottom: it runs from -120° to 120°, measured clockwise from the top */
const START = -120
const SWEEP = 240
const SIZE = 300
const C = SIZE / 2
const R = 112
/** −/+ taps and arrow keys are collected and sent as one set_temperature after this pause */
const SEND_DELAY = 700

const HVAC_ACTIONS = ['heating', 'cooling', 'drying', 'fan', 'idle', 'off', 'requested']
/** Presets with a name of our own; others take HA's translation */
const PRESETS = ['frost', 'eco', 'comfort', 'boost', 'away', 'home', 'sleep', 'activity']
const MODES = ['off', 'heat', 'cool', 'heat_cool', 'auto', 'dry', 'fan_only']

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
const point = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180
  return [C + r * Math.sin(a), C - r * Math.cos(a)] as const
}

/** Cold to warm along the arc, as on the shot: blue, teal, green, yellow, orange, red */
const SCALE: [number, string][] = [[0, '#3b82f6'], [0.22, '#22b8cf'], [0.42, '#4ade80'], [0.62, '#facc15'], [0.8, '#fb923c'], [1, '#ef4444']]

/** The scale's color at a point along it, 0 to 1 */
export function scaleColor(f: number) {
  const at = clamp(f, 0, 1)
  const i = Math.max(1, SCALE.findIndex(([stop]) => stop >= at))
  const [a, ca] = SCALE[i - 1]!
  const [b, cb] = SCALE[i]!
  return `color-mix(in oklab, ${ca}, ${cb} ${Math.round(((at - a) / (b - a)) * 100)}%)`
}

export class AdClimateDetail extends BaseCard<ClimateDetailConfig> {
  static properties = { ...BaseCard.properties, pending: { state: true }, pendingPreset: { state: true } }

  /** Target set here and not yet confirmed by HA */
  pending?: number
  /** Preset tapped and not yet confirmed by HA */
  pendingPreset?: string
  private dragging = false
  private timer?: number

  protected watched() {
    const humidity = this.humiditySensor()
    const entity = this.hass!.states[this.config!.entity]
    return [this.config!.entity, ...(entity ? beneath(entity) : []), ...(humidity ? [humidity.entity_id] : [])]
  }

  private get entity() {
    return this.hass?.states[this.config!.entity]
  }

  private get controllable() {
    const entity = this.entity
    return !!entity && !isUnavailable(entity) && this.canControl(entity.entity_id) && typeof entity.attributes.temperature === 'number'
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    window.clearTimeout(this.timer)
  }

  protected willUpdate(changed?: PropertyValues<this>) {
    super.willUpdate()
    // HA answered: its target and preset count again
    if (changed?.has('hass') && !this.dragging && this.timer === undefined) {
      const old = (changed.get('hass') as typeof this.hass)?.states[this.config!.entity]
      if (old && old !== this.entity) { this.pending = undefined; this.pendingPreset = undefined }
    }
  }

  private range(entity: HassEntity) {
    const a = entity.attributes
    const min = typeof a.min_temp === 'number' ? a.min_temp : 7
    const max = typeof a.max_temp === 'number' && a.max_temp > min ? a.max_temp : 30
    const step = typeof a.target_temp_step === 'number' && a.target_temp_step > 0 ? a.target_temp_step : 0.5
    return { min, max, step }
  }

  /** The thermostat's own humidity, else a humidity sensor in its room */
  private humiditySensor(): HassEntity | undefined {
    const hass = this.hass
    const entity = this.entity
    if (!hass || !entity || typeof entity.attributes.current_humidity === 'number') return undefined
    const area = entityAreaId(hass, entity.entity_id)
    if (!area) return undefined
    return Object.values(hass.states).find(s => s.entity_id.startsWith('sensor.') && deviceClassOf(s) === 'humidity'
      && Number.isFinite(Number(s.state)) && entityAreaId(hass, s.entity_id) === area)
  }

  private humidity(entity: HassEntity) {
    const own = entity.attributes.current_humidity
    if (typeof own === 'number') return own
    const sensor = this.humiditySensor()
    return sensor ? Number(sensor.state) : undefined
  }

  private snap(v: number, entity: HassEntity) {
    const { min, max, step } = this.range(entity)
    return clamp(Math.round(v / step) * step, min, max)
  }

  private angleOf(v: number, entity: HassEntity) {
    const { min, max } = this.range(entity)
    return START + SWEEP * clamp((v - min) / (max - min), 0, 1)
  }

  /** The target at the pointer: the angle around the middle, the gap at the bottom snapped to its nearer end */
  private valueAt(e: PointerEvent, entity: HassEntity) {
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const dx = e.clientX - (box.left + box.width / 2)
    const dy = e.clientY - (box.top + box.height / 2)
    let deg = (Math.atan2(dx, -dy) * 180) / Math.PI
    if (deg > 120) deg = deg > 150 ? -120 : 120
    else if (deg < -120) deg = deg < -150 ? 120 : -120
    const { min, max } = this.range(entity)
    return this.snap(min + ((deg - START) / SWEEP) * (max - min), entity)
  }

  private send(value: number, delay = 0) {
    this.pending = value
    window.clearTimeout(this.timer)
    this.timer = window.setTimeout(() => {
      this.timer = undefined
      Promise.resolve(this.call('climate', 'set_temperature', this.config!.entity, { temperature: value })).catch(() => {
        this.pending = undefined
      })
    }, delay)
  }

  private onDown(e: PointerEvent) {
    const entity = this.entity
    if (!entity || !this.controllable) return
    this.dragging = true
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    window.clearTimeout(this.timer)
    this.timer = undefined
    this.pending = this.valueAt(e, entity)
  }

  private onMove(e: PointerEvent) {
    const entity = this.entity
    if (this.dragging && entity) this.pending = this.valueAt(e, entity)
  }

  private onUp() {
    if (!this.dragging) return
    this.dragging = false
    if (this.pending !== undefined) this.send(this.pending)
  }

  private nudge(direction: number) {
    const entity = this.entity
    if (!entity || !this.controllable) return
    const { step } = this.range(entity)
    this.send(this.snap((this.pending ?? (entity.attributes.temperature as number)) + direction * step, entity), SEND_DELAY)
  }

  private onKey(e: KeyboardEvent) {
    const direction = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]
    if (!direction) return
    e.preventDefault()
    this.nudge(direction)
  }

  private setPreset(mode: string) {
    this.pendingPreset = mode
    Promise.resolve(this.call('climate', 'set_preset_mode', this.config!.entity, { preset_mode: mode })).catch(() => {
      this.pendingPreset = undefined
    })
  }

  private presetLabel(entity: HassEntity, mode: string) {
    return PRESETS.includes(mode) ? t(this.hass, `preset.${mode}` as Key) : this.hass!.formatEntityAttributeValue?.(entity, 'preset_mode', mode) ?? mode
  }

  private modeLabel(entity: HassEntity, mode: string) {
    return this.hass!.formatEntityAttributeValue?.(entity, 'hvac_mode', mode) ?? t(this.hass, `cd.mode.${mode}` as Key)
  }

  private action(entity: HassEntity) {
    const action = climateAction(this.hass!, entity)
    const color = hvacColor(action === 'heating' ? 'heat' : action === 'cooling' ? 'cool' : action)
    const label = HVAC_ACTIONS.includes(action) ? t(this.hass, `hvac.${action}` as Key) : this.hass!.formatEntityState?.(entity) ?? action
    const icon = action === 'heating' ? HVAC_ICONS.heat : action === 'cooling' ? HVAC_ICONS.cool : action === 'off' ? HVAC_ICONS.off : undefined
    return { color, label, icon }
  }

  private fmt(v: number | undefined) {
    return v === undefined ? '–' : this.number(v, Number.isInteger(v) ? 0 : 1)
  }

  static styles = [tokens, css`
    :host { display: block; }
    .wrap { display: flex; flex-direction: column; align-items: center; gap: 18px; padding: 4px 0 8px; }

    .dial { position: relative; width: min(300px, 82vw); aspect-ratio: 1; touch-action: none; user-select: none; cursor: pointer; border-radius: 50%; }
    .dial:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 4px; }
    .dial.locked { cursor: default; }
    .dial.off .scale { opacity: 0.3; filter: saturate(0.3); }
    svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
    .tick { fill: rgba(var(--ad-on-surface), 0.22); }
    .tick.in { fill: rgba(var(--ad-on-surface), 0.55); }
    .scale { transition: opacity 0.3s ease, filter 0.3s ease; }
    .seg { fill: none; stroke-width: 10; }
    .cap { stroke-width: 0; }
    .now { fill: rgb(var(--ad-on-surface)); stroke: var(--ad-surface); stroke-width: 2; }
    .knob { fill: #fff; filter: drop-shadow(0 2px 6px rgba(0, 0, 0, 0.45)); }
    .knob-core { stroke: none; }
    .pending .knob { animation: ad-wait 0.8s ease-in-out infinite alternate; }

    .mid {
      position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: 62%;
      display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; pointer-events: none;
    }
    .act { display: inline-flex; align-items: center; gap: 4px; font-size: var(--ad-fs-s); opacity: var(--ad-o2); }
    .act ha-icon { --mdc-icon-size: 16px; }
    .act.warning { color: rgb(var(--ad-warning)); opacity: 1; }
    .act.info { color: rgb(var(--ad-info)); opacity: 1; }
    .act.primary { color: rgb(var(--ad-primary)); opacity: 1; }
    .target { font-size: var(--ad-fs-2xl); font-weight: 300; letter-spacing: -0.04em; line-height: 1; font-variant-numeric: tabular-nums; }
    .target small { font-size: var(--ad-fs-l); opacity: var(--ad-o2); vertical-align: top; margin-left: 2px; letter-spacing: 0; }
    .pending .target { opacity: 0.7; }
    .reads { display: flex; gap: 12px; font-size: var(--ad-fs-s); opacity: var(--ad-o2); font-variant-numeric: tabular-nums; }
    .reads span { display: inline-flex; align-items: center; gap: 2px; }
    .reads ha-icon { --mdc-icon-size: 16px; }

    /* −/+ sit on the open bottom of the arc */
    .steps { position: absolute; left: 0; right: 0; bottom: 4%; display: flex; justify-content: center; gap: 56px; }
    .step {
      all: unset; box-sizing: border-box; width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; cursor: pointer;
      background: rgba(var(--ad-on-surface), 0.08); box-shadow: inset 0 0 0 1px rgba(var(--ad-on-surface), 0.08);
    }
    .step:active { background: rgba(var(--ad-on-surface), 0.16); }
    .step:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }

    .rows { width: 100%; display: flex; flex-direction: column; gap: 14px; }
    .label { font-size: var(--ad-fs-s); opacity: var(--ad-o2); margin-bottom: 8px; }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; }
    .chip {
      all: unset; box-sizing: border-box; display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 14px; cursor: pointer;
      border-radius: var(--ad-pill, 999px); font-size: var(--ad-fs-s); background: rgba(var(--ad-on-surface), 0.06);
      box-shadow: inset 0 0 0 1px rgba(var(--ad-on-surface), 0.08); transition: background 0.2s ease, color 0.2s ease;
    }
    .chip ha-icon { --mdc-icon-size: 18px; }
    .chip small { opacity: var(--ad-o2); font-variant-numeric: tabular-nums; }
    .chip[aria-pressed=true] { background: rgb(var(--ad-primary)); color: rgb(var(--ad-on-primary)); box-shadow: none; }
    .chip[aria-pressed=true] small { opacity: 0.8; }
    .chip:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
    .chip[disabled] { opacity: 0.4; cursor: default; }
  `]

  /** The arc in short pieces, each in its color of the scale: SVG has no gradient along a path */
  private renderScale() {
    const pieces = 48
    const step = SWEEP / pieces
    const [sx, sy] = point(START, R)
    const [ex, ey] = point(START + SWEEP, R)
    return svg`<g class="scale">
      <circle class="cap" cx=${sx} cy=${sy} r="5" fill=${SCALE[0]![1]}></circle>
      <circle class="cap" cx=${ex} cy=${ey} r="5" fill=${SCALE[SCALE.length - 1]![1]}></circle>
      ${Array.from({ length: pieces }, (_, i) => {
        const from = START + i * step
        // A hair of overlap, so no seams show between the pieces
        const [x1, y1] = point(from, R)
        const [x2, y2] = point(Math.min(from + step + 0.6, START + SWEEP), R)
        return svg`<path class="seg" stroke=${scaleColor((i + 0.5) / pieces)} d="M ${x1} ${y1} A ${R} ${R} 0 0 1 ${x2} ${y2}"></path>`
      })}
    </g>`
  }

  protected render() {
    const entity = this.entity
    if (!entity || !this.hass) return nothing
    const a = entity.attributes
    const control = this.controllable
    const target = this.pending ?? (typeof a.temperature === 'number' ? a.temperature : undefined)
    const current = typeof a.current_temperature === 'number' ? a.current_temperature : undefined
    const humidity = this.humidity(entity)
    const { color, label, icon } = this.action(entity)
    const { min, max } = this.range(entity)
    const off = entity.state === 'off' || isUnavailable(entity)
    const low = typeof a.target_temp_low === 'number' ? a.target_temp_low : undefined
    const high = typeof a.target_temp_high === 'number' ? a.target_temp_high : undefined
    const knob = target !== undefined ? point(this.angleOf(target, entity), R) : undefined
    const knobColor = target !== undefined ? scaleColor((target - min) / (max - min)) : ''
    const mark = current !== undefined ? point(this.angleOf(current, entity), R - 20) : undefined
    const modes = ((a.hvac_modes as string[] | undefined) ?? []).filter(m => MODES.includes(m))
    const presets = ((a.preset_modes as string[] | undefined) ?? []).filter(p => p !== 'none')
    const preset = this.pendingPreset ?? (a.preset_mode as string | undefined)
    const presetTemps = a.preset_temperatures as Record<string, number> | undefined
    const pending = this.pending !== undefined
    return html`
      <div class="wrap">
        <div class="dial ${control ? '' : 'locked'} ${off ? 'off' : ''} ${pending ? 'pending' : ''}"
          role=${control ? 'slider' : nothing} tabindex=${control ? 0 : -1}
          aria-label=${t(this.hass, 'target')} aria-valuemin=${min} aria-valuemax=${max} aria-valuenow=${target ?? nothing}
          aria-valuetext=${`${this.fmt(target)}°`}
          @pointerdown=${this.onDown} @pointermove=${this.onMove} @pointerup=${this.onUp} @pointercancel=${this.onUp} @keydown=${this.onKey}>
          <svg viewBox="0 0 ${SIZE} ${SIZE}" aria-hidden="true">
            ${Array.from({ length: 33 }, (_, i) => {
              const deg = START + (SWEEP * i) / 32
              const [x, y] = point(deg, 136)
              const lit = target !== undefined && deg <= this.angleOf(target, entity) + 0.01
              return svg`<circle class="tick ${lit ? 'in' : ''}" cx=${x} cy=${y} r=${i % 8 === 0 ? 3 : 1.8}></circle>`
            })}
            ${this.renderScale()}
            ${mark ? svg`<circle class="now" cx=${mark[0]} cy=${mark[1]} r="4"></circle>` : nothing}
            ${knob ? svg`<circle class="knob" cx=${knob[0]} cy=${knob[1]} r="13"></circle>
              <circle class="knob-core" cx=${knob[0]} cy=${knob[1]} r="6" fill=${knobColor}></circle>` : nothing}
          </svg>
          <div class="mid">
            <span class="act ${color}">${icon ? html`<ha-icon icon=${icon}></ha-icon>` : nothing}${label}</span>
            ${target !== undefined ? html`<span class="target">${this.fmt(target)}<small>°</small></span>`
              : low !== undefined && high !== undefined ? html`<span class="target">${this.fmt(low)}–${this.fmt(high)}<small>°</small></span>`
              : html`<span class="target">–</span>`}
            <span class="reads">
              ${current !== undefined ? html`<span><ha-icon icon="mdi:thermometer"></ha-icon>${this.fmt(current)}°</span>` : nothing}
              ${humidity !== undefined ? html`<span><ha-icon icon="mdi:water-percent"></ha-icon>${this.number(humidity, 0)} %</span>` : nothing}
            </span>
          </div>
          ${control ? html`<div class="steps">
            <button class="step" aria-label="−" @pointerdown=${(e: Event) => e.stopPropagation()} @click=${() => this.nudge(-1)}><ha-icon icon="mdi:minus"></ha-icon></button>
            <button class="step" aria-label="+" @pointerdown=${(e: Event) => e.stopPropagation()} @click=${() => this.nudge(1)}><ha-icon icon="mdi:plus"></ha-icon></button>
          </div>` : nothing}
        </div>

        ${modes.length > 1 || presets.length ? html`<div class="rows">
          ${modes.length > 1 ? html`<div>
            <div class="label">${t(this.hass, 'cd.mode')}</div>
            <div class="chips" role="group" aria-label=${t(this.hass, 'cd.mode')}>${modes.map(m => html`
              <button class="chip" aria-pressed=${entity.state === m} ?disabled=${!this.canControl(entity.entity_id) || isUnavailable(entity)}
                @click=${() => entity.state !== m && this.call('climate', 'set_hvac_mode', entity.entity_id, { hvac_mode: m })}>
                <ha-icon icon=${HVAC_ICONS[m] ?? 'mdi:thermostat'}></ha-icon>${this.modeLabel(entity, m)}</button>`)}</div>
          </div>` : nothing}
          ${presets.length ? html`<div>
            <div class="label">${t(this.hass, 'vt.presets')}</div>
            <div class="chips" role="group" aria-label=${t(this.hass, 'vt.presets')}>${presets.map(p => {
              const temp = presetTemps?.[`${p}_temp`]
              return html`<button class="chip" aria-pressed=${p === preset} ?disabled=${!this.canControl(entity.entity_id) || isUnavailable(entity)}
                @click=${() => p !== preset && this.setPreset(p)}>${this.presetLabel(entity, p)}
                ${typeof temp === 'number' ? html`<small>${this.fmt(temp)}°</small>` : nothing}</button>`
            })}</div>
          </div>` : nothing}
        </div>` : nothing}
      </div>`
  }
}
