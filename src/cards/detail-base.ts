// What the detail windows for a lock, a vacuum and an on/off sensor share: their entity, the battery, the readings,
// choices and buttons of the same device, and the second tap that what could surprise (opening the door) asks for.
import { html, nothing, type TemplateResult } from 'lit'
import { BaseCard, type BaseConfig } from './base'
import { t } from '../i18n'
import { batteryIcon, batteryLevel, deviceButtons, deviceChoices, deviceReadings } from '../detail'
import { LOW_BATTERY } from '../model'
import { entityIcon, entityName, isUnavailable, shortName } from '../presentation'
import { relativeTime } from '../system'
import type { HassEntity } from '../types'

export interface DetailConfig extends BaseConfig {
  entity: string
}

/** A button waiting for its second tap gives up after this */
const ARMED_FOR = 4_000

export abstract class DetailCard<C extends DetailConfig = DetailConfig> extends BaseCard<C> {
  static properties = { ...BaseCard.properties, armed: { state: true } }

  /** The action waiting for its second tap */
  armed?: string
  private armTimer?: number

  protected watched() {
    const hass = this.hass
    const id = this.config!.entity
    if (!hass) return [id]
    return [id, ...this.related().map(e => e.entity_id)]
  }

  /** Entities besides the main one the window shows and redraws for */
  protected related(): HassEntity[] {
    const hass = this.hass!
    const id = this.config!.entity
    return [...this.readings(), ...deviceChoices(hass, id), ...deviceButtons(hass, id)]
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    window.clearTimeout(this.armTimer)
    this.armed = undefined
  }

  protected get entity() {
    return this.hass?.states[this.config!.entity]
  }

  protected get controllable() {
    const entity = this.entity
    return !!entity && !isUnavailable(entity) && this.canControl(entity.entity_id)
  }

  /** First tap arms, the second within a few seconds runs it */
  protected confirm(key: string, run: () => void) {
    window.clearTimeout(this.armTimer)
    if (this.armed === key) {
      this.armed = undefined
      return run()
    }
    this.armed = key
    this.armTimer = window.setTimeout(() => (this.armed = undefined), ARMED_FOR)
  }

  protected stateText(entity: HassEntity) {
    return this.hass!.formatEntityState?.(entity) ?? entity.state
  }

  protected ago(iso: string) {
    return relativeTime(iso, this.hass?.locale?.language ?? this.hass?.language)
  }

  /** The battery as a fact under the state, red when low */
  protected batteryFact(entity: HassEntity): TemplateResult | typeof nothing {
    const level = batteryLevel(this.hass!, entity)
    if (level === undefined) return nothing
    return html`<span class=${level <= LOW_BATTERY ? 'alert' : ''}><ha-icon icon=${batteryIcon(level)}></ha-icon>${Math.round(level)} %</span>`
  }

  /** A round button with its word beneath */
  protected action(icon: string, label: string, run: () => void, options: { pressed?: boolean; armed?: boolean; disabled?: boolean } = {}) {
    return html`<button class="act ${options.armed ? 'armed' : ''}" aria-pressed=${options.pressed === undefined ? nothing : String(options.pressed)}
      ?disabled=${options.disabled ?? !this.controllable} @click=${run}>
      <span class="ring"><ha-icon icon=${icon}></ha-icon></span><span>${label}</span></button>`
  }

  /** The device's choices as rows of chips, each sent at once; `skip` leaves out one the window shows itself */
  protected renderChoices(skip: (select: HassEntity) => boolean = () => false) {
    const hass = this.hass!
    const device = entityName(this.entity)
    return deviceChoices(hass, this.config!.entity).filter(select => !skip(select)).map(select => {
      const options = select.attributes.options as string[]
      const can = !isUnavailable(select) && this.canControl(select.entity_id)
      return html`<div class="section">
        <div class="label">${shortName(entityName(select), device)}</div>
        <div class="chips" role="group">${options.map(option => html`<button class="chip" aria-pressed=${select.state === option} ?disabled=${!can}
          @click=${() => select.state !== option && this.call(select.entity_id.split('.')[0]!, 'select_option', select.entity_id, { option })}>
          ${hass.formatEntityState?.({ ...select, state: option }) ?? option}</button>`)}</div>
      </div>`
    })
  }

  /** The device's buttons (find the robot, …) beside the window's own actions; `taken` are words the window has already */
  protected deviceButtonActions(taken: string[] = []) {
    const device = entityName(this.entity)
    const words = new Set(taken.map(w => w.toLowerCase()))
    return deviceButtons(this.hass!, this.config!.entity).filter(b => !words.has(shortName(entityName(b), device).toLowerCase())).map(button =>
      this.action((button.attributes.icon as string | undefined) ?? entityIcon(button, false), shortName(entityName(button), device),
        () => this.call(button.entity_id.split('.')[0]!, 'press', button.entity_id), { disabled: isUnavailable(button) || !this.canControl(button.entity_id) }))
  }

  protected readings() {
    return deviceReadings(this.hass!, this.config!.entity)
  }

  /** Readings of the device as rows; a tap opens the reading's own window */
  protected renderReadings(alarm: (e: HassEntity) => boolean = () => false) {
    const readings = this.readings()
    if (!readings.length) return nothing
    const device = entityName(this.entity)
    return html`<div class="section">
      <div class="label">${t(this.hass, 'dev.readings')}</div>
      <div class="rows">${readings.map(r => html`<button class="row" @click=${() => this.moreInfo(r.entity_id)}>
        <ha-icon icon=${(r.attributes.icon as string | undefined) ?? entityIcon(r, r.state === 'on')}></ha-icon>
        <span class="n">${shortName(entityName(r), device)}</span>
        <span class="v ${alarm(r) ? 'alert' : ''}">${this.stateText(r)}</span>
      </button>`)}</div>
    </div>`
  }
}
