import { css, html, nothing } from 'lit'
import { DetailCard } from './detail-base'
import { deviceSiblings } from '../detail'
import { t } from '../i18n'
import { domainOf } from '../presentation'
import { detail } from '../styles/detail'
import { tokens } from '../styles/tokens'

export class AdPersonDetail extends DetailCard {
  static styles = [tokens, detail, css`
    img { width: 94%; aspect-ratio: 1; border-radius: 50%; object-fit: cover; }
    .row { cursor: default; }
    .row .v { white-space: normal; overflow-wrap: anywhere; max-width: 62%; }
  `]

  private get tracker() {
    const entity = this.entity
    if (!entity || domainOf(entity.entity_id) === 'device_tracker') return entity
    const a = entity.attributes
    const source = a.source ?? (Array.isArray(a.device_trackers) ? a.device_trackers[0] : undefined)
    return this.hass!.states[String(source)]
  }

  protected related() {
    const tracker = this.tracker
    return tracker ? [tracker, ...deviceSiblings(this.hass!, tracker.entity_id)] : []
  }

  protected render() {
    const entity = this.entity
    if (!entity) return nothing
    const { state, attributes: a } = entity
    const picture = domainOf(entity.entity_id) === 'person' && a.entity_picture
    const accuracy = a.gps_accuracy ?? this.tracker?.attributes.gps_accuracy
    const zone = this.stateText(entity)
    const home = state === 'home'
    return html`<div class="wrap" style="--tone:var(${home ? '--ad-primary' : '--ad-on-surface'})">
      <div class="disc">${picture ? html`<img src=${picture} alt="">` : html`<ha-icon icon=${domainOf(entity.entity_id) === 'person' ? 'mdi:account' : 'mdi:cellphone-marker'}></ha-icon>`}</div>
      <div class="state"><strong>${zone}</strong><div class="facts">
        ${entity.last_changed ? this.ago(entity.last_changed) : nothing}
        ${this.batteryFact(this.tracker ?? entity)}
      </div></div>
      <div class="rows">
        ${!['not_home', 'unknown', 'unavailable'].includes(state) ? html`<div class="row"><ha-icon icon="mdi:map-marker-outline"></ha-icon>
          <span class="n">${t(this.hass, 'dt.zone')}</span><span class="v">${home ? this.hass?.states['zone.home']?.attributes.friendly_name ?? t(this.hass, 'home') : zone}</span></div>` : nothing}
        ${accuracy != null ? html`<div class="row"><ha-icon icon="mdi:crosshairs-gps"></ha-icon>
          <span class="n">${t(this.hass, 'dt.accuracy')}</span><span class="v">± ${accuracy} m</span></div>` : nothing}
      </div>
    </div>`
  }
}
