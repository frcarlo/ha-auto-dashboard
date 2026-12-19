import { css, html, nothing } from 'lit'
import { keyed } from 'lit/directives/keyed.js'
import { DetailCard } from './detail-base'
import { alarmModes } from '../detail'
import { t } from '../i18n'
import { detail, detailFields } from '../styles/detail'
import { tokens } from '../styles/tokens'

export class AdAlarmDetail extends DetailCard {
  static styles = [tokens, detail, detailFields, css`
    .wrap { gap: 14px; }
    .disc { width: min(140px, 34vw); }
    .pad { display: grid; width: min(100%, 260px); grid-template-columns: repeat(3, 1fr); gap: 6px; }
    input { grid-column: 1/-1; text-align: center; letter-spacing: .3em; }
    .chip { justify-content: center; font-size: 18px; min-height: 42px; }
    .actions { gap: 10px; }
  `]

  private get field() {
    return this.renderRoot.querySelector('input')
  }

  disconnectedCallback() {
    if (this.field) this.field.value = ''
    super.disconnectedCallback()
  }

  private send(service: string) {
    if (!this.controllable) return
    const code = this.field?.value
    if (this.field) this.field.value = ''
    this.call('alarm_control_panel', service, this.entity!.entity_id, code ? { code } : {})
  }

  protected render() {
    const entity = this.entity
    if (!entity) return nothing
    const { state, attributes: a } = entity
    const pending = ['pending', 'arming', 'disarming'].includes(state)
    const tone = pending ? 'warning' : state === 'triggered' ? 'error' : state.startsWith('armed_') ? 'primary' : 'success'
    const numeric = a.code_format === 'number'
    return html`<div class="wrap" style="--tone:var(--ad-${tone})">
      <div class="disc ${pending ? 'working' : ''}"><ha-icon icon=${state === 'triggered' ? 'mdi:shield-alert' : state === 'disarmed' ? 'mdi:shield-off-outline' : 'mdi:shield-lock'}></ha-icon></div>
      <div class="state"><strong class="tone">${this.stateText(entity)}</strong></div>
      ${a.code_format && this.controllable ? keyed(entity.entity_id, html`<div class="pad">
        <input type="password" autocomplete="off" inputmode=${numeric ? 'numeric' : 'text'} placeholder=${t(this.hass, 'dt.code')}
          aria-label=${t(this.hass, 'dt.code')} @input=${(e: Event) => {
            const field = e.target as HTMLInputElement
            if (numeric) field.value = field.value.replace(/\D/g, '')
          }}>
        ${numeric ? html`${[1,2,3,4,5,6,7,8,9].map(n => html`<button class="chip" @click=${() => { this.field!.value += n }}>${n}</button>`)}
          <span></span><button class="chip" @click=${() => { this.field!.value += '0' }}>0</button>
          <button class="chip" aria-label=${t(this.hass, 'dt.erase')} @click=${() => { this.field!.value = this.field!.value.slice(0, -1) }}>
            <ha-icon icon="mdi:backspace-outline"></ha-icon></button>` : nothing}
      </div>`) : nothing}
      <div class="actions">
        ${alarmModes(Number(a.supported_features)).map(([, mode, icon]) => this.action('mdi:' + icon,
          t(this.hass, mode === 'home' || mode === 'away' ? mode : `dt.${mode}`), () => this.send('alarm_arm_' + mode), { pressed: state === 'armed_' + mode }))}
        ${this.action('mdi:shield-off-outline', t(this.hass, 'dt.disarm'), () => this.send('alarm_disarm'), { pressed: state === 'disarmed' })}
      </div>
    </div>`
  }
}
