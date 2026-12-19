import { css, html, nothing } from 'lit'
import { DetailCard } from './detail-base'
import { deviceReadings } from '../detail'
import { t } from '../i18n'
import { switchAsk } from '../model'
import { deviceClassOf, domainOf, entityIcon } from '../presentation'
import { detail } from '../styles/detail'
import { tokens } from '../styles/tokens'
import type { HassEntity } from '../types'

const SPEED = 1, OSCILLATE = 2, DIRECTION = 4, PRESET = 8

export class AdSwitchDetail extends DetailCard {
  static properties = { ...DetailCard.properties, speed: { state: true } }
  speed?: number

  static styles = [tokens, detail, css`
    .speed { display: flex; justify-content: space-between; }
    input { width: 100%; margin: 0; height: 28px; accent-color: rgb(var(--ad-primary)); }
  `]

  protected readings() {
    const order = ['power', 'energy']
    const rank = (e: HassEntity) => {
      const i = order.indexOf(deviceClassOf(e) ?? '')
      return i < 0 ? order.length : i
    }
    return deviceReadings(this.hass!, this.config!.entity, Infinity).sort((a, b) => rank(a) - rank(b)).slice(0, 6)
  }

  protected render() {
    const entity = this.entity
    const hass = this.hass
    if (!entity || !hass) return nothing
    const { entity_id: id, attributes: a } = entity
    const on = entity.state === 'on'
    const ask = switchAsk(entity, hass)
    const armed = ask && ask === this.armed
    const label = armed ? t(hass, ask === 'off' ? 'off.again' : 'on.again') : t(hass, on ? 'off' : 'on')
    const features = domainOf(id) === 'fan' ? Number(a.supported_features) : 0
    const presets: string[] = features & PRESET && Array.isArray(a.preset_modes) ? a.preset_modes : []
    const reverse = a.direction === 'reverse'
    const speed = this.speed ?? (on ? a.percentage : 0)
    const buttons = this.deviceButtonActions()
    return html`<div class="wrap" style="--tone:var(${on ? '--ad-primary' : '--ad-on-surface'})">
      <button class="disc ${this.waiting(id) ? 'busy' : ''}" ?disabled=${!this.controllable} aria-label=${label} aria-pressed=${on}
        @click=${() => ask ? this.confirm(ask, () => this.toggle(entity)) : this.toggle(entity)}>
        <ha-icon icon=${hass.entities[id]?.icon ?? a.icon ?? entityIcon(entity, on)}></ha-icon>
      </button>
      <div class="state">
        <strong class=${armed ? 'armed' : 'tone'}>${armed ? label : this.stateText(entity)}</strong>
        <span class="facts">${this.batteryFact(entity)}${entity.last_changed ? this.ago(entity.last_changed) : nothing}</span>
      </div>
      ${buttons.length || features & (OSCILLATE | DIRECTION) ? html`<div class="actions">
        ${features & OSCILLATE ? this.action('mdi:swap-horizontal', t(hass, 'fd.swing'),
          () => this.call('fan', 'oscillate', id, { oscillating: !a.oscillating }), { pressed: !!a.oscillating }) : nothing}
        ${features & DIRECTION ? this.action(reverse ? 'mdi:rotate-left' : 'mdi:rotate-right', t(hass, reverse ? 'fd.reverse' : 'fd.forward'),
          () => this.call('fan', 'set_direction', id, { direction: reverse ? 'forward' : 'reverse' }), { pressed: reverse }) : nothing}
        ${buttons}
      </div>` : nothing}
      ${features & SPEED ? html`<label class="section"><span class="label speed">${t(hass, 'fd.speed')}<span>${speed == null ? '–' : speed + ' %'}</span></span>
        <input type="range" min="0" max="100" step=${a.percentage_step || 1} .value=${String(speed ?? 0)} ?disabled=${!this.controllable}
          @input=${(e: Event) => { this.speed = Math.round((e.target as HTMLInputElement).valueAsNumber) }}
          @change=${(e: Event) => {
            this.call('fan', 'set_percentage', id, { percentage: Math.round((e.target as HTMLInputElement).valueAsNumber) })
            this.speed = undefined
          }}></label>` : nothing}
      ${presets.length ? html`<div class="section"><div class="label">${t(hass, 'vt.presets')}</div>
        <div class="chips">${presets.map(mode => html`<button class="chip" aria-pressed=${a.preset_mode === mode} ?disabled=${!this.controllable}
          @click=${() => this.call('fan', 'set_preset_mode', id, { preset_mode: mode })}>
          ${hass.formatEntityAttributeValue?.(entity, 'preset_mode', mode) ?? mode}</button>`)}</div></div>` : nothing}
      ${this.renderChoices()}${this.renderReadings()}
    </div>`
  }
}
