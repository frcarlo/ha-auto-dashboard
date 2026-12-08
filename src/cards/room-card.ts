// Port of HArmony's RoomCardWidget.vue, fed from the area instead of hand-picked entities.
import { css, html, nothing } from 'lit'
import { BaseCard, gestures, type BaseConfig } from './base'
import { areaEntities, entityIndex, hideOf, roomSummary, type RoomSummary } from '../model'
import { HVAC_ICONS, entityIcon, entityName, hvacColor, isActive, isUnavailable, stateColor } from '../presentation'
import { tokens } from '../styles/tokens'
import type { HassEntity } from '../types'

interface RoomCardConfig extends BaseConfig {
  area: string
  /** View path of the room page */
  path?: string
  hide_domains?: string[]
  hide_labels?: string[]
  hide_entities?: string[]
  /** false: no area picture behind the card */
  pictures?: boolean
}

export class AdRoomCard extends BaseCard<RoomCardConfig> {
  static styles = [tokens, css`
    /* Fill the grid rows HA reserves (getGridOptions), not just the content height */
    :host { display: block; height: 100%; container-type: inline-size; }
    .card { display: flex; gap: 8px; padding: 12px; cursor: pointer; user-select: none; }
    .card.lit { background: color-mix(in srgb, rgb(var(--ad-warning)) 14%, var(--ad-surface)); filter: drop-shadow(0 1px 3px rgba(0,0,0,.15)); }
    .card.lit::before {
      content: ''; position: absolute; inset: 0; z-index: -1; pointer-events: none;
      background: radial-gradient(ellipse 120% 90% at 0% 0%, rgba(var(--ad-warning), 0.28) 0%, transparent 70%);
    }
    .main { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: space-between; }
    /*
     * Circles and readings that don't fit wrap onto a second line, which the fixed height hides: each one is
     * either whole or gone, never cut off under the ± column.
     */
    .dots { display: flex; flex-wrap: wrap; align-content: flex-start; gap: 8px 4px; height: 28px; overflow: hidden; }
    .values { display: flex; flex-wrap: wrap; align-items: center; align-content: flex-start; gap: 12px 6px; height: 26px; min-width: 0; overflow: hidden; }
    .values > * { flex-shrink: 0; }
    .values > ha-icon { --mdc-icon-size: 18px; opacity: var(--ad-o2); }
    .temp { font-size: var(--ad-fs-l); font-weight: 500; line-height: 1.2; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
    .chip {
      all: unset; display: inline-flex; align-items: center; gap: 3px; padding: 2px 7px 2px 5px; cursor: pointer;
      border-radius: var(--ad-pill, 999px); font-size: var(--ad-fs-xs); background: rgba(var(--ad-on-surface), 0.08); white-space: nowrap;
    }
    .chip ha-icon { --mdc-icon-size: 13px; opacity: var(--ad-o2); }
    /* Rooms with nothing to show still get their icon instead of an empty card */
    .area-icon { --mdc-icon-size: 26px; opacity: 0.35; }
    /* Lights switched by a double tap, waiting for HA */
    .dot.busy { animation: ad-wait 0.8s ease-in-out infinite alternate; }
    @media (prefers-reduced-motion: reduce) { .dot.busy { animation: none; } }
    .room { font-size: var(--ad-fs-s); font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; opacity: var(--ad-o2); }
    .lit .room { opacity: 0.9; }
    .temp-ctl { display: flex; flex-direction: column; align-items: center; justify-content: space-between; }
    .temp-ctl .target { font-size: var(--ad-fs-s); font-weight: 500; }
    .temp-ctl .btn { width: 28px; height: 28px; }

    /*
     * The area's picture behind the card: dimmed and grey while the lights are off, darker still at night,
     * in its own colors with a warm glow while a light is on. A veil from the bottom keeps the text readable.
     */
    .card.photo { --ad-on-surface: 255, 255, 255; color: #fff; background: #20201f; }
    .photo .pic {
      position: absolute; inset: 0; z-index: -1; pointer-events: none;
      background: center / cover no-repeat var(--pic); filter: saturate(0.3) brightness(0.55); transition: filter 0.6s ease;
    }
    .photo.night .pic { filter: saturate(0.15) brightness(0.36); }
    .photo.lit .pic { filter: saturate(1.1) brightness(1); }
    .photo .pic::after {
      content: ''; position: absolute; inset: 0;
      background: linear-gradient(to top, rgba(0, 0, 0, 0.72), rgba(0, 0, 0, 0.18) 58%, rgba(0, 0, 0, 0.32));
    }
    .photo.lit .pic::after {
      background: radial-gradient(ellipse 120% 90% at 0% 0%, rgba(var(--ad-warning), 0.35), transparent 70%),
        linear-gradient(to top, rgba(0, 0, 0, 0.7), rgba(0, 0, 0, 0.12) 58%, rgba(0, 0, 0, 0.25));
    }
    .card.photo.lit { background: #20201f; }
    .photo .room, .photo.lit .room { opacity: 1; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5); }
    .photo .temp { text-shadow: 0 1px 3px rgba(0, 0, 0, 0.45); }
    /* Idle circles and chips as dark glass on the picture; the colored ones keep their color */
    .photo :is(.dot:not(.primary, .warning, .info, .error, .success), .chip, .btn) {
      background: rgba(0, 0, 0, 0.38); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); color: #fff;
    }
    .photo .area-icon { opacity: 0.7; }
    @media (prefers-reduced-motion: reduce) { .photo .pic { transition: none; } }
    /* Narrow cards (phones, 4-up rows) drop the ± column; the climate dot still opens more-info */
    @container (max-width: 170px) {
      .temp-ctl { display: none; }
      .temp { font-size: var(--ad-fs-m); }
    }
  `]

  private tap = gestures({
    tap: () => this.config?.path && this.navigate(this.config.path),
    double: () => this.toggleLights(),
  })

  getGridOptions() {
    return { columns: 6, rows: 2, min_columns: 4, min_rows: 2 }
  }

  protected watched() {
    const own = entityIndex(this.hass!, this.config!.hide_labels).byArea.get(this.config!.area) ?? []
    // The picture darkens after sunset
    return this.config!.pictures !== false && this.hass!.areas[this.config!.area]?.picture ? [...own, 'sun.sun'] : own
  }

  private get summary() {
    return roomSummary(areaEntities(this.hass!, this.config!.area, hideOf(this.config!)))
  }

  private toggleLights() {
    const lights = this.summary.lights.filter(l => !isUnavailable(l))
    if (!lights.length) return
    const anyOn = lights.some(l => l.state === 'on')
    this.call('light', anyOn ? 'turn_off' : 'turn_on', lights.map(l => l.entity_id))
  }

  private dot(entity: HassEntity, icon: string, color: string, title: string, busy = false) {
    return html`<button class="dot ${color} ${busy ? 'busy' : ''}" title=${title} aria-label=${title}
      @pointerdown=${(e: Event) => e.stopPropagation()}
      @click=${(e: Event) => { e.stopPropagation(); this.moreInfo(entity.entity_id) }}>
      <ha-icon icon=${icon}></ha-icon>
    </button>`
  }

  private chip(entity: HassEntity | undefined, icon?: string, text?: string) {
    // Unavailable sensors would only print "unavailable" into the narrow card
    if (!entity || (text === undefined && !Number.isFinite(Number(entity.state)))) return nothing
    const { value, unit } = this.value(entity)
    return html`<button class="chip" @pointerdown=${(e: Event) => e.stopPropagation()}
      @click=${(e: Event) => { e.stopPropagation(); this.moreInfo(entity.entity_id) }}>
      <ha-icon icon=${icon ?? entityIcon(entity)}></ha-icon>${text ?? `${value}${unit}`}
    </button>`
  }

  /** Room for four dots next to the ± column; active ones (open window, unlocked door) win. */
  private statusDots(s: RoomSummary, climate?: HassEntity) {
    const free = 4 - (s.lights.length ? 1 : 0) - (climate ? 1 : 0)
    const alerting = (e: HassEntity) => e.entity_id.startsWith('lock.') ? !isActive(e) : isActive(e)
    return [...s.status].sort((a, b) => Number(alerting(b)) - Number(alerting(a))).slice(0, Math.max(free, 0))
  }

  protected render() {
    const area = this.hass!.areas[this.config!.area]
    if (!area) return nothing
    const s = this.summary
    const lit = s.lights.some(l => l.state === 'on')
    const climate = s.climate
    const target = climate?.attributes.temperature as number | undefined
    const step = (climate?.attributes.target_temp_step as number | undefined) ?? 0.5
    const climateOk = climate && !isUnavailable(climate) && target !== undefined
    const lightsOn = s.lights.filter(l => l.state === 'on').length
    const busy = s.lights.some(l => this.waiting(l.entity_id))
    const picture = this.config!.pictures !== false ? area.picture : undefined
    const night = this.hass!.states['sun.sun']?.state === 'below_horizon'

    return html`<div class="card ${lit ? 'lit' : ''} ${picture ? 'photo' : ''} ${picture && night ? 'night' : ''}" role="button" tabindex="0" aria-label=${area.name}
      @pointerdown=${this.tap.down} @pointerup=${this.tap.up} @pointerleave=${this.tap.up}
      @click=${this.tap.click}
      @keydown=${(e: KeyboardEvent) => e.key === 'Enter' && this.config!.path && this.navigate(this.config!.path)}>
      ${picture ? html`<span class="pic" style=${`--pic: url("${picture.replace(/"/g, '%22')}")`}></span>` : nothing}
      <div class="main">
        <div class="dots">
          ${!s.lights.length && !climate && !s.status.length ? html`<ha-icon class="area-icon" icon=${area.icon ?? 'mdi:texture-box'}></ha-icon>` : nothing}
          ${s.lights.length ? this.dot(s.lights[0]!, lit ? 'mdi:lightbulb' : 'mdi:lightbulb-outline', lit ? 'warning' : '',
            s.lights.length > 1 ? `${lightsOn}/${s.lights.length}` : entityName(s.lights[0]), busy) : nothing}
          ${climate ? this.dot(climate, HVAC_ICONS[climate.state] ?? 'mdi:thermostat', hvacColor(climate.state) === 'muted' ? '' : hvacColor(climate.state),
            this.hass!.formatEntityState?.(climate) ?? climate.state) : nothing}
          ${this.statusDots(s, climate).map(e => {
            const active = isActive(e)
            // A locked lock is the calm state, so only an open lock gets a color
            const color = e.entity_id.startsWith('lock.') ? (active ? '' : 'warning') : (active ? stateColor(e, true) : '')
            return this.dot(e, entityIcon(e, active), color, `${entityName(e)}: ${this.hass!.formatEntityState?.(e) ?? e.state}`)
          })}
        </div>
        <div class="values">
          ${s.temperature ? html`<ha-icon icon="mdi:thermometer"></ha-icon><span class="temp">${this.number(s.temperature.value)}${s.temperature.unit}</span>` : nothing}
          ${s.humidity ? this.chip(s.humidity.entity, 'mdi:water-percent', `${this.number(s.humidity.value, 0)}${s.humidity.unit}`) : nothing}
          ${this.chip(s.co2)}
        </div>
        <span class="room">${area.name}</span>
      </div>
      ${climate && this.canControl(climate.entity_id) ? html`<div class="temp-ctl" @pointerdown=${(e: Event) => e.stopPropagation()} @click=${(e: Event) => e.stopPropagation()}>
        <button class="btn" ?disabled=${!climateOk} aria-label="+"
          @click=${() => this.call('climate', 'set_temperature', climate.entity_id, { temperature: Math.round((target! + step) / step) * step })}>
          <ha-icon icon="mdi:plus"></ha-icon></button>
        <span class="target">${target !== undefined ? `${this.number(target, Number.isInteger(target) ? 0 : 1)}°` : '–'}</span>
        <button class="btn" ?disabled=${!climateOk} aria-label="-"
          @click=${() => this.call('climate', 'set_temperature', climate.entity_id, { temperature: Math.round((target! - step) / step) * step })}>
          <ha-icon icon="mdi:minus"></ha-icon></button>
      </div>` : nothing}
      ${busy ? html`<span class="sweep"></span>` : nothing}
    </div>`
  }
}
