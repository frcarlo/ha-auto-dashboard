// Port of HArmony's RoomCardWidget.vue, fed from the area instead of hand-picked entities.
import { css, html, nothing } from 'lit'
import { BaseCard, gestures, type BaseConfig } from './base'
import { areaEntities, entityIndex, hideOf, roomSummary, withoutStations, type RoomSummary } from '../model'
import { HVAC_ICONS, entityIcon, entityName, hvacColor, isActive, isUnavailable, stateColor } from '../presentation'
import { tokens } from '../styles/tokens'
import { t } from '../i18n'
import { isRoomKind } from '../room-kind'
import { defaultRoomPicture, PICTURES } from '../room-pictures'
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
  /** false: no camera still in place of a picture (Noir) */
  cameras?: boolean
  /** A bundled picture chosen for this room (Noir) */
  picture?: string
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
    /*
     * Noir, after Nixtio's "Smart House" shot: the room's icon in a soft square, its name and what is on, the climate
     * as a pill and a chevron in the head; beneath, the room's picture or a camera's still with "Live" on it, and the
     * status dots as glass over its bottom. Without a picture the dots sit under a large temperature.
     */
    .card.nr { flex-direction: column; gap: 12px; padding: 14px; }
    .nr-head { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .nr-icon {
      flex: none; width: 46px; height: 46px; border-radius: 15px; display: grid; place-items: center;
      background: rgba(var(--ad-on-surface), 0.06); box-shadow: inset 0 0 0 1px rgba(var(--ad-on-surface), 0.08);
    }
    .nr-icon ha-icon { --mdc-icon-size: 24px; opacity: var(--ad-o2); }
    .lit .nr-icon { background: rgba(var(--ad-warning), 0.16); box-shadow: inset 0 0 0 1px rgba(var(--ad-warning), 0.3); }
    .lit .nr-icon ha-icon { color: rgb(var(--ad-warning)); opacity: 1; }
    .nr-title { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .nr-title strong { font-size: var(--ad-fs-l); font-weight: 500; letter-spacing: -0.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .nr-title span { font-size: var(--ad-fs-s); opacity: var(--ad-o2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .lit .nr-title span { color: rgb(var(--ad-warning)); opacity: 1; }
    /* Climate: glass over the picture's top right; without a picture a large reading above the dots */
    .nr-pill {
      all: unset; display: inline-flex; align-items: center; gap: 10px; padding: 6px 12px 6px 8px; border-radius: 999px; cursor: pointer;
      font-size: var(--ad-fs-s); font-variant-numeric: tabular-nums; white-space: nowrap;
    }
    .nr-pill span { display: inline-flex; align-items: center; gap: 2px; }
    .nr-pill ha-icon { --mdc-icon-size: 16px; opacity: 0.7; }
    .nr-pill small { font-size: var(--ad-fs-xs); opacity: 0.7; }
    .nr-pill:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
    .nr-pic .nr-pill {
      position: absolute; right: 10px; top: 10px; z-index: 1; color: #fff; background: rgba(10, 12, 12, 0.5);
      backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.14);
    }
    .nr-body .nr-pill { align-self: flex-start; padding: 0; gap: 14px; font-size: var(--ad-fs-m); position: relative; }
    .nr-body .nr-pill .t { font-size: 2.4em; font-weight: 300; letter-spacing: -0.03em; line-height: 1; }
    .nr-body .nr-pill .t ha-icon { display: none; }
    .nr-body .nr-pill .t small { font-size: 0.4em; align-self: flex-start; margin-top: 0.2em; }
    .nr-chev { flex: none; --mdc-icon-size: 20px; opacity: 0.45; }

    .nr-pic { position: relative; flex: 1; min-height: 0; border-radius: 20px; overflow: hidden; background: #0b0d0d; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.06); }
    .nr-pic img, .nr-pic .bg { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
    .nr-pic .bg { background: center / cover no-repeat var(--pic); }
    .nr-pic img, .nr-pic .bg { filter: saturate(0.75) brightness(0.8); transition: filter 0.6s ease; }
    .night .nr-pic img, .night .nr-pic .bg { filter: saturate(0.55) brightness(0.55); }
    .lit .nr-pic img, .lit .nr-pic .bg { filter: none; }
    .nr-pic::after { content: ''; position: absolute; inset: 0; background: linear-gradient(to top, rgba(0, 0, 0, 0.55), transparent 45%); pointer-events: none; }
    .nr-live {
      position: absolute; left: 10px; top: 10px; z-index: 1; display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px 4px 8px;
      border-radius: 999px; font-size: var(--ad-fs-xs); color: #fff; background: rgba(10, 12, 12, 0.5);
      backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.14);
    }
    .nr-live::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: #ef4444; }
    .nr-pic .dots { position: absolute; left: 10px; right: 10px; bottom: 10px; z-index: 1; height: 28px; }
    .nr-pic .dot:not(.primary, .warning, .info, .error, .success) {
      background: rgba(10, 12, 12, 0.45); color: #fff; backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.16);
    }
    .nr-body { flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: flex-end; gap: 10px; position: relative; }
    .nr-body .watermark { position: absolute; right: -6px; bottom: -10px; --mdc-icon-size: 110px; opacity: 0.05; pointer-events: none; }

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
    // Noir: two to a floor section and high enough for the room's picture beneath its head
    return this.config?.look === 'noir' ? { columns: 12, rows: 4, min_columns: 6, min_rows: 3 } : { columns: 6, rows: 2, min_columns: 4, min_rows: 2 }
  }

  /** A camera in the room whose still stands in for a picture: not a snapshot, one that has a picture */
  private camera(): HassEntity | undefined {
    const cameras = areaEntities(this.hass!, this.config!.area, hideOf(this.config!))
      .filter(e => e.entity_id.startsWith('camera.') && !isUnavailable(e) && typeof e.attributes.entity_picture === 'string')
    return cameras.find(e => !/snapshot|schnappsch|screenshot/.test(`${e.entity_id} ${entityName(e)}`.toLowerCase())) ?? cameras[0]
  }

  protected watched() {
    const own = entityIndex(this.hass!, this.config!.hide_labels).byArea.get(this.config!.area) ?? []
    // The picture darkens after sunset
    const area = this.hass!.areas[this.config!.area]
    const pictured = area?.picture || this.config!.look === 'noir'
    return this.config!.pictures !== false && pictured ? [...own, 'sun.sun'] : own
  }

  private get summary() {
    return roomSummary(withoutStations(this.hass!, areaEntities(this.hass!, this.config!.area, hideOf(this.config!))))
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

  /** The dots: lights, climate and what needs a look (an open window, an unlocked door) */
  private renderDots(s: RoomSummary, free = 4) {
    const lit = s.lights.some(l => l.state === 'on')
    const climate = s.climate
    const lightsOn = s.lights.filter(l => l.state === 'on').length
    const busy = s.lights.some(l => this.waiting(l.entity_id))
    const alerting = (e: HassEntity) => e.entity_id.startsWith('lock.') ? !isActive(e) : isActive(e)
    const status = [...s.status].sort((a, b) => Number(alerting(b)) - Number(alerting(a)))
      .slice(0, Math.max(free - (s.lights.length ? 1 : 0) - (climate ? 1 : 0), 0))
    return html`<div class="dots">
      ${s.lights.length ? this.dot(s.lights[0]!, lit ? 'mdi:lightbulb' : 'mdi:lightbulb-outline', lit ? 'warning' : '',
        s.lights.length > 1 ? `${lightsOn}/${s.lights.length}` : entityName(s.lights[0]), busy) : nothing}
      ${climate ? this.dot(climate, HVAC_ICONS[climate.state] ?? 'mdi:thermostat', hvacColor(climate.state) === 'muted' ? '' : hvacColor(climate.state),
        this.hass!.formatEntityState?.(climate) ?? climate.state) : nothing}
      ${status.map(e => {
        const active = isActive(e)
        const color = e.entity_id.startsWith('lock.') ? (active ? '' : 'warning') : (active ? stateColor(e, true) : '')
        return this.dot(e, entityIcon(e, active), color, `${entityName(e)}: ${this.hass!.formatEntityState?.(e) ?? e.state}`)
      })}
    </div>`
  }

  /** What the head says under the name: the lights on, else what needs a look, else that all is quiet */
  private noirLine(s: RoomSummary) {
    const on = s.lights.filter(l => l.state === 'on').length
    if (on) return on === 1 && s.lights.length === 1 ? t(this.hass, 'nr.light_on') : t(this.hass, 'nr.lights_on', { n: on, of: s.lights.length })
    const alert = s.status.find(e => (e.entity_id.startsWith('lock.') ? !isActive(e) : isActive(e)))
    if (alert) return `${entityName(alert)}: ${this.hass!.formatEntityState?.(alert) ?? alert.state}`
    return s.lights.length ? t(this.hass, 'nr.lights_off') : t(this.hass, 'all_quiet')
  }

  private renderNoir() {
    const area = this.hass!.areas[this.config!.area]!
    const s = this.summary
    const lit = s.lights.some(l => l.state === 'on')
    const busy = s.lights.some(l => this.waiting(l.entity_id))
    const pictures = this.config!.pictures !== false
    // A picture chosen for the card wins over the area's own and its cameras
    const chosen = pictures && isRoomKind(this.config!.picture) ? PICTURES[this.config!.picture] : undefined
    const picture = pictures ? chosen ?? area.picture : undefined
    const camera = pictures && !picture && this.config!.cameras !== false ? this.camera() : undefined
    const still = camera?.attributes.entity_picture as string | undefined
    // Last, a bundled picture of the kind of room its name or icon says, or a neutral room
    const stock = pictures && !picture && !still ? defaultRoomPicture(area) : undefined
    const night = this.hass!.states['sun.sun']?.state === 'below_horizon'
    const pillTarget = s.climate ?? s.temperature?.entity
    const stop = (e: Event) => e.stopPropagation()
    const pill = s.temperature || s.humidity ? html`<button class="nr-pill" @pointerdown=${stop}
      @click=${(e: Event) => { stop(e); if (pillTarget) this.moreInfo(pillTarget.entity_id) }}>
      ${s.temperature ? html`<span class="t"><ha-icon icon="mdi:thermometer"></ha-icon>${this.number(s.temperature.value)}<small>${s.temperature.unit}</small></span>` : nothing}
      ${s.humidity ? html`<span><ha-icon icon="mdi:water-percent"></ha-icon>${this.number(s.humidity.value, 0)}<small>${s.humidity.unit}</small></span>` : nothing}
    </button>` : nothing
    return html`<div class="card nr ${lit ? 'lit' : ''} ${night ? 'night' : ''}" role="button" tabindex="0" aria-label=${area.name}
      @pointerdown=${this.tap.down} @pointerup=${this.tap.up} @pointerleave=${this.tap.up}
      @click=${this.tap.click}
      @keydown=${(e: KeyboardEvent) => e.key === 'Enter' && this.config!.path && this.navigate(this.config!.path)}>
      <div class="nr-head">
        <span class="nr-icon"><ha-icon icon=${area.icon ?? 'mdi:texture-box'}></ha-icon></span>
        <div class="nr-title"><strong>${area.name}</strong><span>${this.noirLine(s)}</span></div>
        ${this.config!.path ? html`<ha-icon class="nr-chev" icon="mdi:chevron-right"></ha-icon>` : nothing}
      </div>
      ${picture || still || stock ? html`<div class="nr-pic">
        ${picture || stock ? html`<span class="bg" style=${`--pic: url("${(picture ?? stock)!.replace(/"/g, '%22')}")`}></span>` : html`<img src=${still!} alt="" loading="lazy">`}
        ${camera ? html`<span class="nr-live">${t(this.hass, 'cam.live')}</span>` : nothing}
        ${pill}
        ${this.renderDots(s, 6)}
      </div>` : html`<div class="nr-body">
        <ha-icon class="watermark" icon=${area.icon ?? 'mdi:texture-box'}></ha-icon>
        ${pill}
        ${this.renderDots(s, 6)}
      </div>`}
      ${busy ? html`<span class="sweep"></span>` : nothing}
    </div>`
  }

  protected render() {
    const area = this.hass!.areas[this.config!.area]
    if (!area) return nothing
    if (this.config!.look === 'noir') return this.renderNoir()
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
