// A room's Area Occupancy Detection as one card: occupied or free with what the room is used for, how likely
// someone is there as a bar with the threshold marked on it, the threshold to set with − and +, and the
// diagnostics it has enabled in small print. A tap on the head opens the status' history.
import { css, html, nothing } from 'lit'
import { BaseCard, type BaseConfig } from './base'
import { t } from '../i18n'
import { activityIcon, percent, type AreaPresence } from '../area-presence'
import { isUnavailable } from '../presentation'
import { tokens } from '../styles/tokens'

interface AreaPresenceConfig extends BaseConfig {
  presence: AreaPresence
}

export class AdAreaPresence extends BaseCard<AreaPresenceConfig> {
  static styles = [tokens, css`
    :host { display: block; height: 100%; }
    .card { display: flex; flex-direction: column; gap: 14px; padding: 14px 16px; }
    .head { display: flex; align-items: center; gap: 12px; min-width: 0; cursor: pointer; border-radius: 12px; }
    .head:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
    .icon { flex: none; width: 44px; height: 44px; display: grid; place-items: center; border-radius: 50%;
      background: rgba(var(--ad-on-surface), 0.07); transition: background 0.3s ease, color 0.3s ease; }
    .icon ha-icon { --mdc-icon-size: 22px; }
    .on .icon { background: rgba(var(--ad-primary), 0.18); color: rgb(var(--ad-primary)); }
    .text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .title { font-size: var(--ad-fs-m); font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .status { font-size: var(--ad-fs-s); opacity: var(--ad-o2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .big { font-size: var(--ad-fs-xl, 1.75rem); }
    .meter { position: relative; height: 10px; border-radius: 5px; background: rgba(var(--ad-on-surface), 0.08); }
    .fill { position: absolute; inset: 0 auto 0 0; border-radius: 5px; background: rgba(var(--ad-on-surface), 0.35); transition: width 0.6s ease; }
    .on .fill { background: rgb(var(--ad-primary)); }
    .mark { position: absolute; top: -4px; bottom: -4px; width: 2px; margin-left: -1px; border-radius: 1px; background: rgb(var(--ad-on-surface)); }
    @media (prefers-reduced-motion: reduce) { .fill { transition: none; } }
    .scale { display: flex; justify-content: space-between; margin-top: 6px; font-size: var(--ad-fs-xs, 0.75rem); opacity: var(--ad-o3); }
    .threshold { display: flex; align-items: center; gap: 8px; font-size: var(--ad-fs-s); }
    .threshold .label { flex: 1; opacity: var(--ad-o2); }
    .threshold .value { min-width: 44px; text-align: center; font-weight: 500; font-variant-numeric: tabular-nums; }
    .details { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: var(--ad-fs-xs, 0.75rem); opacity: var(--ad-o2); }
    .details button { all: unset; cursor: pointer; }
    .details button:focus-visible { outline: 2px solid rgb(var(--ad-primary)); }
    .details b { font-weight: 600; font-variant-numeric: tabular-nums; }
  `]

  setConfig(config: AreaPresenceConfig) {
    if (!config?.presence?.device) throw new Error('presence required')
    super.setConfig(config)
  }

  getCardSize() {
    return 3
  }

  protected watched() {
    return this.config!.presence.entities
  }

  /** Sets the threshold one step up or down, within the number's range */
  private nudge(step: number) {
    const id = this.config!.presence.threshold!
    const entity = this.hass!.states[id]!
    const a = entity.attributes
    const size = Number(a.step) || 1
    const value = Math.min(Number(a.max ?? 100), Math.max(Number(a.min ?? 1), (Number(entity.state) || 0) + step * size))
    this.call('number', 'set_value', id, { value })
  }

  private detail(id: string) {
    const entity = this.hass!.states[id]
    if (!entity || isUnavailable(entity)) return nothing
    const { value, unit } = this.value(entity)
    const name = String(this.hass!.entities[id]?.name ?? entity.attributes.friendly_name ?? id).replace(/^Belegung\s+|^Occupancy\s+/i, '')
    return html`<button @click=${() => this.moreInfo(id)}>${name} <b>${value}${unit ? ` ${unit}` : ''}</b></button>`
  }

  protected render() {
    if (!this.config || !this.hass) return nothing
    const hass = this.hass
    const p = this.config.presence
    const status = p.status ? hass.states[p.status] : undefined
    const probability = percent(p.probability ? hass.states[p.probability]?.state : undefined)
    const thresholdEntity = p.threshold ? hass.states[p.threshold] : undefined
    const threshold = percent(thresholdEntity?.state)
    const occupied = status ? status.state === 'on' : probability !== undefined && threshold !== undefined && probability >= threshold
    const off = status ? isUnavailable(status) : probability === undefined
    const activityEntity = p.activity ? hass.states[p.activity] : undefined
    const activity = activityEntity && !isUnavailable(activityEntity) && activityEntity.state !== 'unoccupied'
      ? hass.formatEntityState?.(activityEntity) ?? activityEntity.state.replace(/_/g, ' ') : undefined
    const line = off ? t(hass, 'mu.unavailable')
      : [t(hass, occupied ? 'ap.occupied' : 'ap.free'), occupied ? activity : undefined].filter(Boolean).join(' · ')
    const canSet = !!thresholdEntity && !isUnavailable(thresholdEntity) && this.canControl(thresholdEntity.entity_id)
    const open = () => p.status ? this.moreInfo(p.status) : p.probability && this.moreInfo(p.probability)
    return html`<div class="card ${occupied && !off ? 'on' : ''}">
      <div class="head" role="button" tabindex="0" aria-label="${t(hass, 'ap.title')}: ${line}"
        @click=${open} @keydown=${(e: KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && open()}>
        <span class="icon"><ha-icon icon=${activityIcon(occupied ? activityEntity?.state : undefined, occupied)}></ha-icon></span>
        <span class="text"><span class="title">${t(hass, 'ap.title')}</span><span class="status">${line}</span></span>
        ${probability !== undefined ? html`<span><span class="big">${this.number(probability, 0)}</span><span class="unit">%</span></span>` : nothing}
      </div>
      ${probability !== undefined ? html`<div>
        <div class="meter" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow=${Math.round(probability)} aria-label=${t(hass, 'ap.probability')}>
          <div class="fill" style="width: ${probability}%"></div>
          ${threshold !== undefined ? html`<div class="mark" style="left: ${threshold}%" title=${t(hass, 'ap.threshold')}></div>` : nothing}
        </div>
        <div class="scale"><span>0 %</span><span>100 %</span></div>
      </div>` : nothing}
      ${thresholdEntity ? html`<div class="threshold">
        <span class="label">${t(hass, 'ap.threshold')}</span>
        <button class="btn" aria-label=${t(hass, 'dt.decrease')} ?disabled=${!canSet} @click=${() => this.nudge(-5)}><ha-icon icon="mdi:minus"></ha-icon></button>
        <span class="value">${threshold !== undefined ? `${this.number(threshold, 0)} %` : '–'}</span>
        <button class="btn" aria-label=${t(hass, 'dt.increase')} ?disabled=${!canSet} @click=${() => this.nudge(5)}><ha-icon icon="mdi:plus"></ha-icon></button>
      </div>` : nothing}
      ${p.details.length ? html`<div class="details">${p.details.map(id => this.detail(id))}</div>` : nothing}
    </div>`
  }
}
