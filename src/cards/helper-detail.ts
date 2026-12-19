import { css, html, nothing } from 'lit'
import { keyed } from 'lit/directives/keyed.js'
import { DetailCard } from './detail-base'
import { countdown, durationMs } from './timers'
import { helperControl } from '../detail'
import { t } from '../i18n'
import { timerLeft } from '../model'
import { domainOf, entityIcon, entityName } from '../presentation'
import { detail, detailFields } from '../styles/detail'
import { tokens } from '../styles/tokens'
import type { HassEntity } from '../types'

export class AdHelperDetail extends DetailCard {
  static properties = { ...DetailCard.properties, preview: { state: true } }
  preview?: string

  static styles = [tokens, detail, detailFields, css`
    form { width: 100%; display: grid; justify-items: center; gap: 14px; }
    .disc { font-size: 32px; font-variant-numeric: tabular-nums; color: rgb(var(--tone)); }
    .act { overflow-wrap: normal; }
    .field > span { display: flex; justify-content: space-between; }
  `]

  private tick?: number

  protected updated() {
    window.clearTimeout(this.tick)
    if (this.isConnected && this.entity?.state === 'active' && domainOf(this.entity.entity_id) === 'timer') {
      this.tick = window.setTimeout(() => this.requestUpdate(), 1000)
    }
  }

  disconnectedCallback() {
    window.clearTimeout(this.tick)
    super.disconnectedCallback()
  }

  private send(service: string, data?: Record<string, unknown>) {
    const id = this.entity!.entity_id
    if (this.controllable) this.call(domainOf(id), service, id, data)
  }

  private form(entity: HassEntity, dateTime: boolean) {
    const { state, attributes: a } = entity
    const password = a.mode === 'password'
    const submit = (event: SubmitEvent) => {
      event.preventDefault()
      const form = event.target as HTMLFormElement
      const data = Object.fromEntries(new FormData(form))
      if (typeof data.time === 'string' && data.time.length === 5) data.time += ':00'
      this.send(dateTime ? 'set_datetime' : 'set_value', data)
      if (password) form.reset()
    }
    return html`<form @submit=${submit}>
      ${dateTime ? html`
        ${a.has_date ? html`<label class="field">${t(this.hass, 'dt.date')}<input name="date" type="date" required
          .value=${state.slice(0, 10)} ?disabled=${!this.controllable}></label>` : nothing}
        ${a.has_time ? html`<label class="field">${t(this.hass, 'dt.time')}<input name="time" type="time" required step="1"
          .value=${state.slice(-8)} ?disabled=${!this.controllable}></label>` : nothing}`
        : html`<input name="value" aria-label=${entityName(entity)} type=${password ? 'password' : 'text'} autocomplete="off"
          .value=${password ? '' : state} minlength=${a.min ?? 0} maxlength=${a.max ?? 255} pattern=${a.pattern || nothing}
          ?required=${a.min > 0} ?disabled=${!this.controllable}>`}
      <button class="chip submit" ?disabled=${!this.controllable}>${t(this.hass, 'set.save')}</button>
    </form>`
  }

  private siren(entity: HassEntity) {
    const { supported_features, available_tones } = entity.attributes
    const on = entity.state === 'on'
    const tones: [string, string][] = Array.isArray(available_tones)
      ? available_tones.map(name => [name, name]) : Object.entries(available_tones ?? {})
    return html`<form @submit=${(event: SubmitEvent) => {
      event.preventDefault()
      const data = new FormData(event.target as HTMLFormElement)
      this.send(on ? 'turn_off' : 'turn_on', {
        ...(data.has('tone') ? { tone: data.get('tone') } : {}),
        ...(data.has('volume') ? { volume_level: Number(data.get('volume')) / 100 } : {}),
      })
    }}>
      ${!on && supported_features & 4 && tones.length ? html`<label class="field">${t(this.hass, 'dt.tone')}
        <select name="tone" ?disabled=${!this.controllable}>${tones.map(([key, name]) => html`<option value=${key}>${name}</option>`)}</select></label>` : nothing}
      ${!on && supported_features & 8 ? html`<label class="field">${t(this.hass, 'mu.volume')}
        <input type="range" name="volume" value="50" ?disabled=${!this.controllable}></label>` : nothing}
      ${supported_features & (on ? 2 : 1) ? html`<button class="chip submit" ?disabled=${!this.controllable}>${t(this.hass, on ? 'dev.switch_off' : 'dev.switch_on')}</button>` : nothing}
    </form>`
  }

  private controls(entity: HassEntity, control: string) {
    const { attributes: a, state } = entity
    const disabled = !this.controllable
    switch (control) {
      case 'range':
      case 'number':
        return html`<label class="field"><span><span>${a.min} ${a.unit_of_measurement}</span><span>${a.max} ${a.unit_of_measurement}</span></span>
          <input type=${control} min=${a.min} max=${a.max} step=${a.step ?? 1} .value=${state} ?disabled=${disabled}
            aria-label=${entityName(entity)} @input=${(event: Event) => {
              this.preview = (event.target as HTMLInputElement).value
            }} @change=${(event: Event) => {
              const input = event.target as HTMLInputElement
              this.preview = undefined
              if (input.reportValidity() && Number.isFinite(input.valueAsNumber)) this.send('set_value', { value: input.valueAsNumber })
            }}></label>`
      case 'list':
      case 'chips': {
        const options: string[] = a.options ?? []
        const label = (option: string) => this.stateText({ ...entity, state: option })
        const choose = (option: string) => this.send('select_option', { option })
        return control === 'list' ? html`<select aria-label=${entityName(entity)} ?disabled=${disabled}
          @change=${(event: Event) => choose((event.target as HTMLSelectElement).value)}>
          ${options.map(option => html`<option .selected=${option === state} value=${option}>${label(option)}</option>`)}</select>`
          : html`<div class="chips">${options.map(option => html`<button class="chip" aria-pressed=${option === state}
            ?disabled=${disabled} @click=${() => choose(option)}>${label(option)}</button>`)}</div>`
      }
      case 'text':
      case 'datetime': return this.form(entity, control === 'datetime')
      case 'timer': return html`<div class="actions">
        ${state === 'active' ? this.action('mdi:pause', t(this.hass, 'timer.pause'), () => this.send('pause'))
          : this.action('mdi:play', t(this.hass, state === 'paused' ? 'timer.resume' : 'dev.start'), () => this.send('start'))}
        ${state !== 'idle' ? this.action('mdi:close', t(this.hass, 'timer.cancel'), () => this.send('cancel')) : nothing}
      </div>`
      case 'counter': return html`<div class="actions">
        ${this.action('mdi:minus', t(this.hass, 'dt.decrease'), () => this.send('decrement'), { disabled: disabled || (a.minimum != null && Number(state) <= a.minimum) })}
        ${this.action('mdi:plus', t(this.hass, 'dt.increase'), () => this.send('increment'), { disabled: disabled || (a.maximum != null && Number(state) >= a.maximum) })}
        ${this.action('mdi:restore', t(this.hass, 'dt.reset'), () => this.send('reset'))}
      </div>`
      case 'siren': return this.siren(entity)
      default: return nothing
    }
  }

  protected render() {
    const entity = this.entity
    if (!entity) return nothing
    const control = helperControl(entity)
    const button = control === 'button'
    const left = control === 'timer' ? timerLeft(entity) ?? durationMs(entity.attributes.duration) : undefined
    const fallback = control === 'datetime' ? 'mdi:calendar-clock' : control === 'text' ? 'mdi:form-textbox' : entityIcon(entity)
    const icon = html`<ha-icon icon=${this.hass?.entities[entity.entity_id]?.icon ?? entity.attributes.icon ?? fallback}></ha-icon>`
    const value = this.preview === undefined ? this.stateText(entity) : this.stateText({ ...entity, state: this.preview })
    return html`<div class="wrap">
      ${button ? html`<button class="disc ${this.waiting(entity.entity_id) ? 'busy' : ''}" ?disabled=${!this.controllable}
        aria-label=${t(this.hass, 'dev.press')} @click=${() => this.send('press')}>${icon}</button>`
        : html`<div class="disc">${control === 'counter' ? value : left === undefined ? icon : countdown(left)}</div>`}
      <div class="state">${control === 'counter' ? nothing : html`<strong class="tone">${button ? t(this.hass, 'dev.press') : entity.attributes.mode === 'password' ? '••••' : value}</strong>`}
        ${button && Number.isFinite(Date.parse(entity.state)) ? html`<div class="facts">${this.ago(entity.state)}</div>` : nothing}
      </div>
      ${keyed(entity.entity_id, this.controls(entity, control))}
    </div>`
  }
}
