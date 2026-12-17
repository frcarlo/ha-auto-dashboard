// A light up close, in the dashboard's window in place of HA's dialog: a dial like a lamp's ring, its arc as bright
// as the light, a scale of dots around it and the lamp in the middle, glowing as bright. Dragging along the ring or
// the arrow keys set the brightness, a tap on the lamp switches it. Beneath, what the light can do besides: its
// white from warm to cold and a few colors. After the dial in Phenomenon Studio's "Sentry" shot on Dribbble.
import { css, html, nothing, svg, type PropertyValues } from 'lit'
import { BaseCard, type BaseConfig } from './base'
import { t } from '../i18n'
import { entityIcon, isUnavailable } from '../presentation'
import { tokens } from '../styles/tokens'
import type { HassEntity } from '../types'

interface LightDetailConfig extends BaseConfig {
  entity: string
}

/** The ring leaves a gap at the bottom: it runs from -135° to 135°, measured clockwise from the top */
const START = -135
const SWEEP = 270
const KEY_STEP = 5
const SIZE = 300
const C = SIZE / 2
const R = 108

/** Colors to pick, as hue and saturation, like the swatches of a lamp's app */
const SWATCHES: [number, number][] = [[30, 70], [0, 85], [330, 70], [270, 65], [220, 80], [190, 75], [140, 65], [55, 80]]

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
const point = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180
  return [C + r * Math.sin(a), C - r * Math.cos(a)] as const
}
const arc = (from: number, to: number, r = R) => {
  const [x1, y1] = point(from, r)
  const [x2, y2] = point(to, r)
  return `M ${x1} ${y1} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`
}

/** Kelvin as a color, near enough for a slider and the arc (Tanner Helland's approximation) */
export function kelvinRgb(kelvin: number): [number, number, number] {
  const k = clamp(kelvin, 1000, 40000) / 100
  const r = k <= 66 ? 255 : 329.698727446 * (k - 60) ** -0.1332047592
  const g = k <= 66 ? 99.4708025861 * Math.log(k) - 161.1195681661 : 288.1221695283 * (k - 60) ** -0.0755148492
  const b = k >= 66 ? 255 : k <= 19 ? 0 : 138.5177312231 * Math.log(k - 10) - 305.0447927307
  return [r, g, b].map(v => Math.round(clamp(v, 0, 255))) as [number, number, number]
}

const COLOR_MODES = ['hs', 'rgb', 'rgbw', 'rgbww', 'xy']

export class AdLightDetail extends BaseCard<LightDetailConfig> {
  static properties = { ...BaseCard.properties, level: { state: true }, kelvin: { state: true } }

  /** Brightness while dragging or stepping, before HA answers */
  level?: number
  /** White while sliding, before HA answers */
  kelvin?: number
  private dragging = false

  protected watched() {
    return [this.config!.entity]
  }

  private get entity() {
    return this.hass?.states[this.config!.entity]
  }

  private get controllable() {
    const entity = this.entity
    return !!entity && !isUnavailable(entity) && this.canControl(entity.entity_id)
  }

  private modes(entity: HassEntity) {
    return (entity.attributes.supported_color_modes as string[] | undefined) ?? []
  }

  private brightness(entity: HassEntity) {
    if (entity.state !== 'on') return 0
    return this.modes(entity).some(m => m !== 'onoff') ? Math.round((entity.attributes.brightness ?? 255) / 2.55) : 100
  }

  protected willUpdate(changed?: PropertyValues<this>) {
    super.willUpdate()
    // HA answered: what it says counts again
    if (changed?.has('hass') && !this.dragging) {
      const old = (changed.get('hass') as typeof this.hass)?.states[this.config!.entity]
      if (old !== this.entity) { this.level = undefined; this.kelvin = undefined }
    }
  }

  /** The level at the pointer: the angle around the middle, the gap at the bottom snapped to its nearer end */
  private levelAt(e: PointerEvent) {
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const dx = e.clientX - (box.left + box.width / 2)
    const dy = e.clientY - (box.top + box.height / 2)
    let deg = (Math.atan2(dx, -dy) * 180) / Math.PI
    if (deg > 135) deg = deg > 157.5 ? -135 : 135
    else if (deg < -135) deg = deg < -157.5 ? 135 : -135
    return clamp(Math.round(((deg - START) / SWEEP) * 100), 1, 100)
  }

  private onDown(e: PointerEvent) {
    if (!this.controllable || !this.dimmable) return
    // The lamp in the middle is a button of its own
    if ((e.target as Element).closest('.lamp')) return
    this.dragging = true
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    this.level = this.levelAt(e)
  }

  private onMove(e: PointerEvent) {
    if (this.dragging) this.level = this.levelAt(e)
  }

  private onUp() {
    if (!this.dragging) return
    this.dragging = false
    if (this.level !== undefined) this.call('light', 'turn_on', this.config!.entity, { brightness_pct: this.level })
  }

  private onKey(e: KeyboardEvent) {
    const entity = this.entity
    if (!entity || !this.controllable || !this.dimmable) return
    const step = { ArrowRight: KEY_STEP, ArrowUp: KEY_STEP, ArrowLeft: -KEY_STEP, ArrowDown: -KEY_STEP, PageUp: 25, PageDown: -25 }[e.key]
    const to = e.key === 'Home' ? 1 : e.key === 'End' ? 100 : step ? clamp((this.level ?? this.brightness(entity)) + step, 1, 100) : undefined
    if (to === undefined) return
    e.preventDefault()
    this.level = to
    this.call('light', 'turn_on', entity.entity_id, { brightness_pct: to })
  }

  private get dimmable() {
    const entity = this.entity
    return !!entity && this.modes(entity).some(m => m !== 'onoff')
  }

  private setKelvin(e: Event) {
    this.kelvin = Number((e.target as HTMLInputElement).value)
  }

  private sendKelvin() {
    if (this.kelvin !== undefined) this.call('light', 'turn_on', this.config!.entity, { color_temp_kelvin: this.kelvin })
  }

  /** The light's color now, for the arc and the glow */
  private tint(entity: HassEntity): [number, number, number] {
    if (this.kelvin !== undefined) return kelvinRgb(this.kelvin)
    const rgb = entity.attributes.rgb_color as [number, number, number] | undefined
    if (entity.attributes.color_mode !== 'color_temp' && Array.isArray(rgb) && rgb.length === 3) return rgb
    const k = Number(entity.attributes.color_temp_kelvin)
    return Number.isFinite(k) && k > 0 ? kelvinRgb(k) : [255, 176, 72]
  }

  static styles = [tokens, css`
    :host { display: block; }
    .wrap { display: flex; flex-direction: column; align-items: center; gap: 20px; padding: 4px 0 8px; }

    .dial { position: relative; width: min(300px, 82vw); aspect-ratio: 1; touch-action: none; user-select: none; cursor: pointer; border-radius: 50%; }
    .dial:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 4px; }
    .dial.off, .dial.locked { cursor: default; }
    svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
    .tick { fill: rgba(var(--ad-on-surface), 0.28); }
    .mark { stroke: rgba(var(--ad-on-surface), 0.7); stroke-width: 3; stroke-linecap: round; }
    .track { fill: none; stroke: rgba(var(--ad-on-surface), 0.08); stroke-width: 16; stroke-linecap: round; }
    .inner { fill: none; stroke: rgba(var(--ad-on-surface), 0.1); stroke-width: 1; }
    .level { fill: none; stroke-width: 16; stroke-linecap: round; filter: drop-shadow(0 0 10px rgba(var(--tint), 0.45)); }
    .knob { fill: #fff; filter: drop-shadow(0 2px 6px rgba(0, 0, 0, 0.45)); }
    .busy .knob { animation: ad-wait 0.8s ease-in-out infinite alternate; }

    /* The lamp in the middle: its glow as bright as the light */
    .lamp {
      all: unset; position: absolute; left: 50%; top: 50%; width: 58%; aspect-ratio: 1; transform: translate(-50%, -50%);
      border-radius: 50%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; cursor: pointer;
    }
    .lamp:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
    .lamp::before {
      content: ''; position: absolute; inset: -10%; border-radius: 50%; z-index: -1; pointer-events: none;
      background: radial-gradient(circle, rgba(var(--tint), 0.55), rgba(var(--tint), 0.12) 45%, transparent 70%);
      opacity: var(--glow, 0); transition: opacity 0.3s ease;
    }
    .lamp ha-icon { --mdc-icon-size: 64px; color: rgba(var(--ad-on-surface), 0.35); transition: color 0.3s ease; }
    .on .lamp ha-icon { color: rgb(var(--tint)); filter: drop-shadow(0 0 14px rgba(var(--tint), 0.6)); }
    .pct { font-size: var(--ad-fs-xl); font-weight: 300; letter-spacing: -0.03em; line-height: 1; font-variant-numeric: tabular-nums; }
    .pct small { font-size: var(--ad-fs-m); opacity: var(--ad-o2); margin-left: 1px; letter-spacing: 0; }
    .word { font-size: var(--ad-fs-s); opacity: var(--ad-o2); }

    .rows { width: 100%; display: flex; flex-direction: column; gap: 14px; }
    .label { display: flex; justify-content: space-between; font-size: var(--ad-fs-s); opacity: var(--ad-o2); margin-bottom: 8px; }

    /* White from warm to cold: a thick rounded strip in the light's own colors with a white handle */
    input[type=range] {
      -webkit-appearance: none; appearance: none; width: 100%; height: 32px; margin: 0; border-radius: var(--ad-pill, 999px);
      background: linear-gradient(to right, var(--stops)); cursor: pointer; box-shadow: inset 0 0 0 1px rgba(var(--ad-on-surface), 0.1);
    }
    input[type=range]::-webkit-slider-thumb {
      -webkit-appearance: none; width: 26px; height: 26px; border-radius: 50%; background: #fff; border: 0;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4), inset 0 0 0 3px rgba(0, 0, 0, 0.08);
    }
    input[type=range]::-moz-range-thumb {
      width: 26px; height: 26px; border-radius: 50%; background: #fff; border: 0; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
    }
    input[type=range]:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 3px; }
    input[disabled] { opacity: 0.4; cursor: default; }

    .swatches { display: flex; flex-wrap: wrap; gap: 10px; }
    .swatch {
      all: unset; width: 36px; height: 36px; border-radius: 50%; cursor: pointer; box-sizing: border-box;
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.18), 0 4px 12px rgba(0, 0, 0, 0.2);
    }
    .swatch:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
    .swatch[disabled] { opacity: 0.4; cursor: default; }
  `]

  protected render() {
    const entity = this.entity
    if (!entity || !this.hass) return nothing
    const id = entity.entity_id
    const on = entity.state === 'on'
    const level = this.level ?? this.brightness(entity)
    const lit = level > 0 && (on || this.level !== undefined)
    const control = this.controllable
    const dimmable = this.dimmable
    const tint = this.tint(entity).join(', ')
    const end = START + (SWEEP * clamp(level, 0, 100)) / 100
    const [kx, ky] = point(end, R)
    const modes = this.modes(entity)
    const temp = modes.includes('color_temp')
    const color = modes.some(m => COLOR_MODES.includes(m))
    const minK = Number(entity.attributes.min_color_temp_kelvin) || 2000
    const maxK = Number(entity.attributes.max_color_temp_kelvin) || 6500
    const kelvin = this.kelvin ?? (Number(entity.attributes.color_temp_kelvin) || Math.round((minK + maxK) / 2))
    const stops = Array.from({ length: 6 }, (_, i) => `rgb(${kelvinRgb(minK + ((maxK - minK) * i) / 5).join(',')})`).join(', ')
    const word = isUnavailable(entity) ? t(this.hass, 'unavailable') : on ? (dimmable ? '' : t(this.hass, 'on')) : t(this.hass, 'off')
    const busy = this.waiting(id)
    return html`
      <div class="wrap" style="--tint:${tint}">
        <div class="dial ${lit ? 'on' : 'off'} ${control ? '' : 'locked'} ${busy ? 'busy' : ''}"
          role=${dimmable ? 'slider' : nothing} tabindex=${dimmable && control ? 0 : -1}
          aria-label=${t(this.hass, 'ld.brightness')} aria-valuemin="1" aria-valuemax="100" aria-valuenow=${level}
          aria-valuetext=${`${level} %`} aria-disabled=${!control}
          @pointerdown=${this.onDown} @pointermove=${this.onMove} @pointerup=${this.onUp} @pointercancel=${this.onUp} @keydown=${this.onKey}>
          <svg viewBox="0 0 ${SIZE} ${SIZE}" aria-hidden="true">
            <defs>
              <linearGradient id="lv" x1="0" y1="1" x2="1" y2="0">
                <stop offset="0" stop-color="rgb(${tint})" stop-opacity="0.75"></stop>
                <stop offset="1" stop-color="rgb(${tint})"></stop>
              </linearGradient>
            </defs>
            ${Array.from({ length: 24 }, (_, i) => {
              const deg = i * 15
              if (deg % 90 === 0) {
                const [x1, y1] = point(deg, 130)
                const [x2, y2] = point(deg, 144)
                return svg`<line class="mark" x1=${x1} y1=${y1} x2=${x2} y2=${y2}></line>`
              }
              const [x, y] = point(deg, 137)
              return svg`<circle class="tick" cx=${x} cy=${y} r="2.2"></circle>`
            })}
            <path class="track" d=${arc(START, START + SWEEP)}></path>
            <circle class="inner" cx=${C} cy=${C} r=${R - 22}></circle>
            ${lit ? svg`<path class="level" stroke="url(#lv)" d=${arc(START, Math.max(end, START + 0.5))}></path>` : nothing}
            ${dimmable && lit ? svg`<circle class="knob" cx=${kx} cy=${ky} r="11"></circle>` : nothing}
          </svg>
          <button class="lamp" style="--glow:${lit ? 0.35 + level / 154 : 0}" ?disabled=${!control}
            aria-label=${t(this.hass, on ? 'off' : 'on')} aria-pressed=${on}
            @click=${() => this.call('light', 'toggle', id)}>
            <ha-icon icon=${this.hass.entities[id]?.icon ?? entityIcon(entity, on)}></ha-icon>
            ${lit && dimmable ? html`<span class="pct">${level}<small>%</small></span>` : html`<span class="word">${word}</span>`}
          </button>
        </div>

        ${temp || color ? html`<div class="rows">
          ${temp ? html`<div>
            <div class="label"><span>${t(this.hass, 'ld.warm')}</span><span>${t(this.hass, 'ld.cold')}</span></div>
            <input type="range" min=${minK} max=${maxK} step="50" .value=${String(kelvin)} style="--stops:${stops}"
              aria-label=${t(this.hass, 'ld.white')} ?disabled=${!control}
              @input=${this.setKelvin} @change=${this.sendKelvin}>
          </div>` : nothing}
          ${color ? html`<div>
            <div class="label"><span>${t(this.hass, 'ld.color')}</span></div>
            <div class="swatches">${SWATCHES.map(([h, s]) => html`<button class="swatch" style="background:hsl(${h} ${s}% 55%)"
              aria-label=${`${t(this.hass!, 'ld.color')} ${h}°`} ?disabled=${!control}
              @click=${() => this.call('light', 'turn_on', id, { hs_color: [h, s] })}></button>`)}</div>
          </div>` : nothing}
        </div>` : nothing}
      </div>`
  }
}
