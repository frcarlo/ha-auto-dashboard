// Row of scene and script buttons on Home. The first tap asks, the second runs it and shows a short check,
// or a cross when HA refused. With the good-night check the row starts with its button and the one for leaving
// home, each opening the window.
import { css, html, nothing } from 'lit'
import { BaseCard, type BaseConfig } from './base'
import { t } from '../i18n'
import { domainOf, entityIcon, entityName, isUnavailable } from '../presentation'
import { tokens } from '../styles/tokens'
import type { HassEntity } from '../types'
import { scrollRow } from '../scroll-row'
import { loadSceneTints, onTint, tintOf } from '../scene-colors'
import { nightCheck, type CheckMode, type GoodNightSettings } from '../good-night'
import { GOOD_NIGHT_EVENT } from './good-night'
import { ANNOUNCE_EVENT, ANNOUNCE_PICKED_EVENT, pickedSpeakers } from './announce'
import type { AnnounceSettings } from '../announce'

interface ScenesConfig extends BaseConfig {
  entities: string[]
  /** The good-night check's and leaving home's buttons first in the row */
  good_night?: GoodNightSettings
  /** The announcement button after them, opening its window */
  announce?: AnnounceSettings
}

type Feedback = 'ok' | 'error'

export class AdScenes extends BaseCard<ScenesConfig> {
  static properties = { ...BaseCard.properties, feedback: { state: true }, armed: { state: true } }
  feedback: Record<string, Feedback> = {}
  /** The scene waiting for its second tap */
  armed?: string
  private timer?: number
  private armTimer?: number

  static styles = [tokens, css`
    :host { display: block; }
    .row { display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; padding: 2px; margin: -2px; }
    .row::-webkit-scrollbar { display: none; }
    button {
      all: unset; flex: 0 0 auto; display: inline-flex; align-items: center; gap: 8px; cursor: pointer; box-sizing: border-box;
      padding: 8px 14px 8px 8px; min-height: 44px; border-radius: 16px; background: var(--ad-surface); box-shadow: var(--ad-shadow);
    }
    :host([glass]) button { background: var(--ad-glass-bg); backdrop-filter: var(--ad-glass-blur); -webkit-backdrop-filter: var(--ad-glass-blur); }
    button:focus-visible { outline: 2px solid rgb(var(--ad-primary)); }
    button[disabled] { cursor: default; opacity: 0.5; }
    .dot { width: 28px; height: 28px; }
    .text { display: flex; flex-direction: column; gap: 1px; }
    .name { font-size: var(--ad-fs-s); font-weight: 500; white-space: nowrap; }
    .sub { font-size: var(--ad-fs-xs); opacity: var(--ad-o2); white-space: nowrap; display: inline-flex; align-items: center; gap: 4px; }
    .pulse { width: 6px; height: 6px; border-radius: 50%; background: rgb(var(--ad-primary)); animation: pulse 1.2s ease-in-out infinite; }
    @keyframes pulse { 50% { opacity: 0.3; } }
    @media (prefers-reduced-motion: reduce) { .pulse { animation: none; } }
    /* Waiting for the second tap */
    button.armed { box-shadow: inset 0 0 0 2px rgb(var(--ad-primary)); }
    button.armed .sub { color: rgb(var(--ad-primary)); opacity: 1; font-weight: 500; }
    :host([noir]) button { border-radius: var(--ad-pill); background: transparent; box-shadow: var(--ad-outline); }
    :host([noir]) button:is(.armed, :has(.pulse, .success)) {
      background: var(--ad-selected); color: var(--ad-on-selected); box-shadow: none;
    }
    :host([noir]) button.armed .sub { color: inherit; }
    :host([noir]) button.armed .dot { color: inherit; background: color-mix(in srgb, currentColor 12%, transparent); }
    .dot.night { background: rgba(var(--ad-primary), 0.16); color: rgb(var(--ad-primary)); }
  `]

  getGridOptions() {
    return { columns: 'full', rows: 'auto' }
  }

  getCardSize() {
    return 1
  }

  /** The announcement button tells how many speakers are picked, which the window changes */
  private onPicked = () => this.requestUpdate()

  connectedCallback() {
    super.connectedCallback()
    window.addEventListener(ANNOUNCE_PICKED_EVENT, this.onPicked)
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    window.removeEventListener(ANNOUNCE_PICKED_EVENT, this.onPicked)
    window.clearTimeout(this.timer)
    window.clearTimeout(this.armTimer)
    this.armed = undefined
  }

  /** A scene can change half the house, so it runs on the second tap */
  private tap(entity: HassEntity) {
    window.clearTimeout(this.armTimer)
    if (this.armed === entity.entity_id) {
      this.armed = undefined
      return this.run(entity)
    }
    this.armed = entity.entity_id
    this.armTimer = window.setTimeout(() => { this.armed = undefined }, 4000)
  }

  /** What the good-night button counted last time: one closed since has left the list and must still redraw it */
  private counted: string[] = []

  protected watched() {
    const night = this.config!.good_night
    // The button counts what is open, so it follows those
    return [...this.config!.entities, ...this.counted, ...(night && this.hass ? nightCheck(this.hass, night).flatMap(s => s.items.map(i => i.entity)) : [])]
  }

  /** "Good night" with what is still on or open, "Leave home" with what is on; a tap opens the check */
  private checkButtons(night: GoodNightSettings) {
    const sections = nightCheck(this.hass!, night)
    this.counted = sections.flatMap(s => s.items.map(i => i.entity))
    const open = this.counted.length
    // Leaving switches lights and what plays
    const on = sections.filter(s => s.key === 'lights' || s.key === 'media').reduce((n, s) => n + s.items.length, 0)
    const button = (mode: CheckMode, icon: string, name: string, sub: string) => html`<button
      @click=${() => window.dispatchEvent(new CustomEvent(GOOD_NIGHT_EVENT, { detail: { mode } }))}>
      <span class="dot night"><ha-icon icon=${icon}></ha-icon></span>
      <span class="text"><span class="name">${name}</span><span class="sub">${sub}</span></span>
    </button>`
    return html`
      ${night.night !== false ? button('night', 'mdi:weather-night', t(this.hass, 'night.title'),
        open ? t(this.hass, 'night.short', { n: open }) : t(this.hass, 'night.all_set')) : nothing}
      ${night.leave ? button('leave', 'mdi:home-export-outline', t(this.hass, 'leave.title'),
        on ? t(this.hass, 'leave.short', { n: on }) : t(this.hass, 'night.all_set')) : nothing}`
  }

  /** "Announcement" with the speakers picked last; a tap opens the window */
  private announceButton(settings: AnnounceSettings) {
    const offered = new Set(settings.speakers.map(s => s.entity))
    const n = pickedSpeakers().filter(id => offered.has(id)).length
    return html`<button @click=${() => window.dispatchEvent(new CustomEvent(ANNOUNCE_EVENT))}>
      <span class="dot night"><ha-icon icon="mdi:bullhorn-outline"></ha-icon></span>
      <span class="text"><span class="name">${t(this.hass, 'an.title')}</span>
        <span class="sub">${n ? t(this.hass, n === 1 ? 'an.to_one' : 'an.to_n', { n }) : t(this.hass, 'an.pick')}</span></span>
    </button>`
  }

  protected updated() {
    // The colour each scene's lights get; HA only tells admins, the others keep the plain buttons
    if (this.hass && this.config) void loadSceneTints(this.hass, this.config.entities).then(changed => changed && this.requestUpdate())
  }

  private async run(entity: HassEntity) {
    const id = entity.entity_id
    let result: Feedback = 'ok'
    try {
      await this.call(domainOf(id), 'turn_on', id)
    } catch {
      result = 'error'
    }
    this.feedback = { ...this.feedback, [id]: result }
    window.clearTimeout(this.timer)
    this.timer = window.setTimeout(() => { this.feedback = {} }, 1500)
  }

  /** "vor 5 Min." from a timestamp; scenes keep their last activation as state, scripts in last_triggered. */
  private ago(iso?: string) {
    const time = iso ? Date.parse(iso) : NaN
    if (!Number.isFinite(time)) return undefined
    const minutes = Math.round((time - Date.now()) / 60_000)
    const format = new Intl.RelativeTimeFormat(this.hass!.locale?.language ?? this.hass!.language, { numeric: 'auto', style: 'short' })
    if (Math.abs(minutes) < 60) return format.format(minutes, 'minute')
    if (Math.abs(minutes) < 60 * 24) return format.format(Math.round(minutes / 60), 'hour')
    return format.format(Math.round(minutes / 1440), 'day')
  }

  private sub(entity: HassEntity) {
    if (domainOf(entity.entity_id) === 'script' && entity.state === 'on') {
      return html`<span class="pulse"></span>${t(this.hass, 'running')}`
    }
    return this.ago(domainOf(entity.entity_id) === 'scene' ? entity.state : entity.attributes.last_triggered) ?? nothing
  }

  protected render() {
    const entities = this.config!.entities.map(id => this.hass!.states[id]).filter((e): e is HassEntity => !!e)
    return html`<div class="row" ${scrollRow()}>
      ${this.config!.good_night ? this.checkButtons(this.config!.good_night) : nothing}
      ${this.config!.announce ? this.announceButton(this.config!.announce) : nothing}
      ${entities.map(entity => {
        const feedback = this.feedback[entity.entity_id]
        const icon = feedback === 'ok' ? 'mdi:check' : feedback === 'error' ? 'mdi:alert-circle-outline'
          : this.hass!.entities[entity.entity_id]?.icon ?? entity.attributes.icon ?? entityIcon(entity)
        const color = feedback === 'ok' ? 'success' : feedback === 'error' ? 'error' : ''
        const armed = this.armed === entity.entity_id
        // The scene in the light it makes: warm white, red, blue; while the check or the cross shows, their colour
        const tint = feedback ? undefined : tintOf(entity.entity_id)
        const style = Array.isArray(tint) ? `background: rgb(${tint.join(',')}); color: ${onTint(tint)}` : ''
        return html`<button class=${armed ? 'armed' : ''} ?disabled=${isUnavailable(entity) || !this.canControl(entity.entity_id)}
          @click=${() => this.tap(entity)}>
          <span class="dot ${color}" style=${style}><ha-icon icon=${icon}></ha-icon></span>
          <span class="text"><span class="name">${entityName(entity)}</span><span class="sub">${armed ? t(this.hass, 'run.again_long') : this.sub(entity)}</span></span>
        </button>`
      })}
    </div>`
  }
}
