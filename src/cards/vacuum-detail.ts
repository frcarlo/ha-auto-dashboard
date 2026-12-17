// A robot vacuum up close, in the dashboard's window in place of HA's dialog: a large disc that breathes while it
// cleans and starts or pauses it, its battery and what it reports, the actions it supports as round buttons, its
// suction power and other choices as chips, and its readings (area, time) beneath.
// After the vacuum in Phenomenon Studio's "Sentry" shot on Dribbble.
import { html, nothing } from 'lit'
import { DetailCard } from './detail-base'
import { t } from '../i18n'
import { isUnavailable } from '../presentation'
import { tokens } from '../styles/tokens'
import { detail } from '../styles/detail'
import type { HassEntity } from '../types'

// vacuum supported_features
const PAUSE = 4
const STOP = 8
const RETURN_HOME = 16
const FAN_SPEED = 32
const LOCATE = 512
const CLEAN_SPOT = 1024
const START = 8192

const WORKING = ['cleaning', 'returning']

export class AdVacuumDetail extends DetailCard {
  static styles = [tokens, detail]

  private has(entity: HassEntity, feature: number) {
    return (((entity.attributes.supported_features as number | undefined) ?? 0) & feature) !== 0
  }

  private tone(entity: HassEntity) {
    if (isUnavailable(entity)) return '--ad-on-surface'
    if (entity.state === 'error') return '--ad-error'
    if (entity.state === 'cleaning') return '--ad-primary'
    if (entity.state === 'returning' || entity.state === 'paused') return '--ad-warning'
    return '--ad-success'
  }

  private run(service: string, data: Record<string, unknown> = {}) {
    this.call('vacuum', service, this.config!.entity, data)
  }

  /** Start or go on; pause while it cleans */
  private startPause(entity: HassEntity) {
    if (entity.state === 'cleaning' && this.has(entity, PAUSE)) return this.run('pause')
    this.run('start')
  }

  protected render() {
    const entity = this.entity
    const hass = this.hass
    if (!entity || !hass) return nothing
    const cleaning = entity.state === 'cleaning'
    const working = WORKING.includes(entity.state)
    const busy = this.waiting(entity.entity_id)
    const status = entity.attributes.status as string | undefined
    const speeds = (entity.attributes.fan_speed_list as string[] | undefined) ?? []
    const speed = entity.attributes.fan_speed as string | undefined
    const words: string[] = [t(hass, 'dev.start'), t(hass, 'dev.pause'), t(hass, 'dev.dock'), t(hass, 'vd.stop'), t(hass, 'vd.locate'), t(hass, 'vd.spot')]
    return html`<div class="wrap" style="--tone: var(${this.tone(entity)})">
      <button class="disc ${busy ? 'busy' : working ? 'working' : ''}" ?disabled=${!this.controllable || !this.has(entity, START)}
        aria-label=${cleaning ? t(hass, 'dev.pause') : t(hass, 'dev.start')} @click=${() => this.startPause(entity)}>
        <ha-icon icon=${entity.state === 'error' ? 'mdi:robot-vacuum-alert' : 'mdi:robot-vacuum'}></ha-icon>
      </button>
      <div class="state">
        <strong class="tone">${this.stateText(entity)}</strong>
        <span class="facts">
          ${status && status.toLowerCase() !== entity.state ? html`<span>${status}</span>` : nothing}
          ${this.batteryFact(entity)}
          <span>${entity.last_changed ? this.ago(entity.last_changed) : nothing}</span>
        </span>
      </div>
      <div class="actions">
        ${this.has(entity, START) ? this.action(cleaning && this.has(entity, PAUSE) ? 'mdi:pause' : 'mdi:play', t(hass, cleaning && this.has(entity, PAUSE) ? 'dev.pause' : 'dev.start'),
          () => this.startPause(entity), { pressed: cleaning }) : nothing}
        ${this.has(entity, STOP) ? this.action('mdi:stop', t(hass, 'vd.stop'), () => this.run('stop'), { disabled: !this.controllable || !working }) : nothing}
        ${this.has(entity, RETURN_HOME) ? this.action('mdi:home-import-outline', t(hass, 'dev.dock'), () => this.run('return_to_base'),
          { pressed: entity.state === 'returning', disabled: !this.controllable || entity.state === 'docked' }) : nothing}
        ${this.has(entity, CLEAN_SPOT) ? this.action('mdi:target', t(hass, 'vd.spot'), () => this.run('clean_spot')) : nothing}
        ${this.has(entity, LOCATE) ? this.action('mdi:map-marker-question-outline', t(hass, 'vd.locate'), () => this.run('locate')) : nothing}
        ${this.deviceButtonActions(words)}
      </div>
      ${this.has(entity, FAN_SPEED) && speeds.length > 1 ? html`<div class="section">
        <div class="label">${t(hass, 'vd.suction')}</div>
        <div class="chips" role="group">${speeds.map(s => html`<button class="chip" aria-pressed=${s === speed} ?disabled=${!this.controllable}
          @click=${() => s !== speed && this.run('set_fan_speed', { fan_speed: s })}>${hass.formatEntityAttributeValue?.(entity, 'fan_speed', s) ?? s}</button>`)}</div>
      </div>` : nothing}
      ${this.renderChoices(select => this.has(entity, FAN_SPEED) && speeds.length > 1
        && (select.attributes.options as string[]).join('|') === speeds.join('|'))}
      ${this.renderReadings()}
    </div>`
  }
}
