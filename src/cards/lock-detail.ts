// A lock up close, in the dashboard's window in place of HA's dialog: a large disc in the lock's color (green
// locked, amber unlocked or open, red jammed) that locks and unlocks, the door beside it and the battery, and the
// actions beneath. Unlocking and opening the door ask for a second tap, as everywhere on the dashboard.
// After the door lock in Phenomenon Studio's "Sentry" shot on Dribbble.
import { html, nothing } from 'lit'
import { DetailCard } from './detail-base'
import { t } from '../i18n'
import { doorOf } from '../detail'
import { isUnavailable } from '../presentation'
import { tokens } from '../styles/tokens'
import { detail } from '../styles/detail'
import type { HassEntity } from '../types'

/** lock supported_features: lock.open unlatches the door */
const OPEN = 1
const MOVING = ['locking', 'unlocking', 'opening']

export class AdLockDetail extends DetailCard {
  static styles = [tokens, detail]

  protected related(): HassEntity[] {
    const door = doorOf(this.hass!, this.config!.entity)
    return [...super.related(), ...(door ? [door] : [])]
  }

  private tone(entity: HassEntity) {
    if (isUnavailable(entity)) return '--ad-on-surface'
    if (entity.state === 'jammed') return '--ad-error'
    if (entity.state === 'locked' || entity.state === 'locking') return '--ad-success'
    return '--ad-warning'
  }

  private icon(entity: HassEntity) {
    return entity.state === 'jammed' ? 'mdi:lock-alert' : entity.state === 'open' || entity.state === 'opening' ? 'mdi:door-open'
      : entity.state === 'locked' || entity.state === 'locking' ? 'mdi:lock' : 'mdi:lock-open-variant'
  }

  private lock() {
    this.call('lock', 'lock', this.config!.entity)
  }

  private unlock() {
    this.confirm('unlock', () => this.call('lock', 'unlock', this.config!.entity))
  }

  private open() {
    this.confirm('open', () => this.call('lock', 'open', this.config!.entity))
  }

  protected render() {
    const entity = this.entity
    const hass = this.hass
    if (!entity || !hass) return nothing
    const id = entity.entity_id
    const locked = entity.state === 'locked'
    const moving = MOVING.includes(entity.state) || this.waiting(id)
    const control = this.controllable
    // A lock that wants a code gets it in HA's dialog, which has the keypad
    const code = !!entity.attributes.code_format
    const door = doorOf(hass, id)
    const doorOpen = door?.state === 'on'
    const canOpen = ((entity.attributes.supported_features as number | undefined) ?? 0) & OPEN
    const armed = this.armed
    return html`<div class="wrap" style="--tone: var(${this.tone(entity)})">
      <button class="disc ${moving ? 'busy' : ''}" ?disabled=${!control || code}
        aria-label=${armed === 'unlock' ? t(hass, 'popup.unlock_again') : locked ? t(hass, 'do_unlock') : t(hass, 'do_lock')}
        @click=${() => (locked ? this.unlock() : this.lock())}>
        <ha-icon icon=${this.icon(entity)}></ha-icon>
      </button>
      <div class="state">
        <strong class=${armed ? 'armed' : 'tone'}>${armed === 'unlock' ? t(hass, 'popup.unlock_again') : armed === 'open' ? t(hass, 'popup.open_again') : this.stateText(entity)}</strong>
        <span class="facts">
          ${door ? html`<span class=${doorOpen ? 'alert' : ''}><ha-icon icon=${doorOpen ? 'mdi:door-open' : 'mdi:door-closed'}></ha-icon>
            ${t(hass, doorOpen ? 'ld.door_open' : 'ld.door_closed')}</span>` : nothing}
          ${this.batteryFact(entity)}
          <span>${entity.last_changed ? this.ago(entity.last_changed) : nothing}</span>
        </span>
      </div>
      ${code ? html`<p class="note">${t(hass, 'ld.code')}</p>
        <button class="link" @click=${() => this.moreInfo(id, true)}>${t(hass, 'mi.native')}</button>`
        : html`<div class="actions">
          ${this.action('mdi:lock', t(hass, 'popup.lock'), () => this.lock(), { pressed: locked })}
          ${this.action('mdi:lock-open-variant', t(hass, 'popup.unlock'), () => this.unlock(), { pressed: entity.state === 'unlocked', armed: armed === 'unlock' })}
          ${canOpen ? this.action('mdi:door-open', t(hass, 'popup.open'), () => this.open(), { pressed: entity.state === 'open', armed: armed === 'open' }) : nothing}
          ${this.deviceButtonActions()}
        </div>`}
      ${this.renderChoices()}
      ${this.renderReadings()}
    </div>`
  }
}
