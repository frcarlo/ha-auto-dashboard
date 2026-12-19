import { css, html, nothing } from 'lit'
import { DetailCard } from './detail-base'
import { t } from '../i18n'
import { domainOf } from '../presentation'
import { detail, detailFields } from '../styles/detail'
import { tokens } from '../styles/tokens'

export class AdRunDetail extends DetailCard {
  static styles = [tokens, detail, detailFields, css`
    .switch { display: flex; align-items: center; gap: 12px; }
    .switch input { appearance: none; width: 52px; border-radius: 24px; padding: 3px; cursor: pointer; }
    .switch input::before { content: ''; display: block; width: 22px; height: 22px; border-radius: 50%; background: currentColor; }
    .switch input:checked { background: rgb(var(--ad-primary)); color: rgb(var(--ad-on-primary)); }
    .switch input:checked::before { transform: translateX(22px); }
  `]

  protected render() {
    const entity = this.entity
    if (!entity) return nothing
    const { entity_id: id, state, attributes: a } = entity
    const domain = domainOf(id)
    const scene = domain === 'scene'
    const running = domain === 'script' && state === 'on'
    const last = String(scene ? state : a.last_triggered)
    const armed = this.armed === id
    const label = t(this.hass, armed ? 'run.again_long' : scene ? 'dt.activate' : running ? 'dt.stop' : 'dt.run')
    const run = () => this.call(domain, running ? 'turn_off' : domain === 'automation' ? 'trigger' : 'turn_on', id)
    return html`<div class="wrap" style=${armed ? '--tone:var(--ad-warning)' : ''}>
      <button class="disc ${running ? 'working' : ''}" ?disabled=${!this.controllable} aria-label=${label}
        @click=${() => scene ? this.confirm(id, run) : run()}>
        <ha-icon icon=${running ? 'mdi:stop' : armed ? 'mdi:check' : 'mdi:play'}></ha-icon>
      </button>
      <div class="state"><strong class="tone">${label}</strong>
        ${domain === 'script' ? this.stateText(entity) : nothing}
        <div class="facts">${t(this.hass, scene ? 'dt.activated' : 'dt.triggered')} · ${Number.isFinite(Date.parse(last)) ? this.ago(last) : t(this.hass, 'face.screen_never')}</div>
      </div>
      ${domain === 'automation' ? html`<label class="switch">${this.stateText(entity)}
        <input type="checkbox" role="switch" .checked=${state === 'on'} ?disabled=${!this.controllable}
          @change=${() => this.call(domain, state === 'on' ? 'turn_off' : 'turn_on', id)}></label>` : nothing}
    </div>`
  }
}
