// A device with many settings of its own as one card on its room page (see devices.ts): what it does now, a few
// readings and its main action. A tap opens a window with everything it offers: switches, choices, sliders and
// buttons above, its readings below. What could surprise asks for a second tap, as on the tiles.
import { css, html, nothing, type TemplateResult } from 'lit'
import { live } from 'lit/directives/live.js'
import { BaseCard, type BaseConfig } from './base'
import { t } from '../i18n'
import { deviceLabel, type DeviceCard } from '../devices'
import { domainOf, entityIcon, entityName, isActive, isUnavailable, shortName } from '../presentation'
import { switchAsk } from '../model'
import { noirRange } from '../styles/noir'
import { tokens } from '../styles/tokens'
import type { HassEntity, HomeAssistant } from '../types'

export interface DeviceCardConfig extends BaseConfig {
  device: DeviceCard
  area_name?: string
  /** Only the window, opened by the card around it (an appliance's); it says "closed" when it shuts */
  window_only?: boolean
  /** What the window says under the name, if the card around it knows better than the main entity's state */
  status?: string
}

/** A button waiting for its second tap gives up after this */
const ARMED_FOR = 4_000
/** Readings on the card itself */
const CARD_READINGS = 3
/** Choices shown as buttons side by side up to this many, a list beyond */
const MAX_SEGMENTS = 4

/** States in which the device is busy and the card's own button pauses it */
const WORKING = new Set(['cleaning', 'mowing', 'returning', 'opening'])
const busy = (e: HassEntity) => isActive(e) || WORKING.has(e.state)
/** The entity's own icon if it brings one, the dashboard's otherwise */
const iconOf = (e: HassEntity) => (e.attributes.icon as string | undefined) ?? entityIcon(e, busy(e))

const SWITCHES = new Set(['switch', 'input_boolean', 'fan', 'siren', 'humidifier'])
const CHOICES = new Set(['select', 'input_select'])
const NUMBERS = new Set(['number', 'input_number'])
const BUTTONS = new Set(['button', 'input_button'])
/** A choice that starts what it names (Home Connect's active program): it asks for a second tap, like a button */
const starts = (hass: HomeAssistant, e: HassEntity) =>
  hass.entities[e.entity_id]?.translation_key === 'active_program' || /_(active_program|aktives_programm)$/.test(e.entity_id)

/** Device-level actions with their service, icon and label */
type Action = { service: string; icon: string; label: 'dev.start' | 'dev.pause' | 'dev.dock' | 'dev.open' | 'dev.close' }
const VACUUM: Action[] = [
  { service: 'start', icon: 'mdi:play', label: 'dev.start' },
  { service: 'pause', icon: 'mdi:pause', label: 'dev.pause' },
  { service: 'return_to_base', icon: 'mdi:home-import-outline', label: 'dev.dock' },
]
const MOWER: Action[] = [
  { service: 'start_mowing', icon: 'mdi:play', label: 'dev.start' },
  { service: 'pause', icon: 'mdi:pause', label: 'dev.pause' },
  { service: 'dock', icon: 'mdi:home-import-outline', label: 'dev.dock' },
]
const VALVE: Action[] = [
  { service: 'open_valve', icon: 'mdi:valve-open', label: 'dev.open' },
  { service: 'close_valve', icon: 'mdi:valve-closed', label: 'dev.close' },
]
const ACTIONS: Record<string, Action[]> = { vacuum: VACUUM, lawn_mower: MOWER, valve: VALVE }
export class AdDevice extends BaseCard<DeviceCardConfig> {
  static properties = { ...BaseCard.properties, open: { type: Boolean }, armed: { state: true } }
  open = false
  /** `entity|action` waiting for its second tap */
  armed?: string
  private armTimer?: number

  static styles = [tokens, css`
    :host { display: block; height: 100%; }
    .card { display: flex; flex-direction: column; gap: 12px; padding: 14px 16px; cursor: pointer; }
    .card:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
    .head { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .icon {
      flex: none; width: 40px; height: 40px; display: grid; place-items: center; border-radius: 12px;
      background: rgba(var(--ad-on-surface), 0.07); transition: background 0.3s ease, color 0.3s ease;
    }
    .icon ha-icon { --mdc-icon-size: 22px; }
    .on .icon { background: rgba(var(--ad-warning), 0.18); color: rgb(var(--ad-warning)); }
    .text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .title { font-size: var(--ad-fs-m); font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .status { font-size: var(--ad-fs-s); opacity: var(--ad-o2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .on .status { color: rgb(var(--ad-warning)); opacity: 1; font-weight: 500; }
    .main-act {
      all: unset; flex: none; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px;
      border-radius: var(--ad-pill, 999px); font-size: var(--ad-fs-s); font-weight: 500; background: rgba(var(--ad-on-surface), 0.08);
    }
    .main-act ha-icon { --mdc-icon-size: 18px; }
    .main-act.ask { background: rgb(var(--ad-warning)); color: #fff; }
    .main-act:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
    .readings { display: flex; gap: 20px; min-width: 0; overflow: hidden; }
    .reading { display: flex; flex-direction: column; min-width: 0; }
    .reading b { font-size: var(--ad-fs-l); font-weight: 500; line-height: 1.15; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .reading b small { font-size: var(--ad-fs-s); font-weight: 400; opacity: var(--ad-o2); margin-left: 2px; }
    .reading span { font-size: var(--ad-fs-xs); opacity: var(--ad-o2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .more { display: flex; align-items: center; gap: 4px; font-size: var(--ad-fs-s); opacity: var(--ad-o3); }
    .more ha-icon { --mdc-icon-size: 16px; }

    /* The window with everything the device offers */
    dialog {
      border: none; padding: 0; border-radius: 20px; width: min(520px, calc(100vw - 24px)); max-height: calc(100dvh - 24px);
      box-sizing: border-box; background: var(--ad-surface); color: rgb(var(--ad-on-surface)); box-shadow: 0 16px 48px rgba(0, 0, 0, 0.35);
      font-family: inherit;
    }
    :host([paper]) dialog { border-radius: 12px; box-shadow: inset 0 0 0 1px var(--ad-edge), 0 16px 48px rgba(0, 0, 0, 0.25); }
    dialog::backdrop { background: rgba(0, 0, 0, 0.45); }
    .sheet { display: flex; flex-direction: column; max-height: calc(100dvh - 24px); }
    .sheet header { display: flex; align-items: center; gap: 12px; padding: 16px 16px 12px 20px; }
    .sheet header .text { gap: 0; }
    .sheet header .title { font-size: var(--ad-fs-l); }
    .close { all: unset; cursor: pointer; flex: none; width: 40px; height: 40px; display: grid; place-items: center; border-radius: 50%; }
    .close:hover { background: rgba(var(--ad-on-surface), 0.08); }
    .close:focus-visible { outline: 2px solid rgb(var(--ad-primary)); }
    .body { overflow-y: auto; padding: 0 20px 20px; display: flex; flex-direction: column; gap: 18px; overscroll-behavior: contain; }
    .group h4 { margin: 0 0 6px; font-size: var(--ad-fs-s); font-weight: 500; opacity: var(--ad-o2); }
    .rows { display: flex; flex-direction: column; border-radius: 14px; background: rgba(var(--ad-on-surface), 0.04); }
    :host([paper]) .rows { border-radius: 8px; background: none; box-shadow: inset 0 0 0 1px var(--ad-edge); }
    .row { display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 6px 12px; box-sizing: border-box; }
    .row + .row { border-top: 1px solid rgba(var(--ad-on-surface), 0.07); }
    .row.wide { flex-wrap: wrap; row-gap: 6px; padding-bottom: 10px; }
    .row > ha-icon { --mdc-icon-size: 20px; flex: none; opacity: var(--ad-o2); }
    .row.on > ha-icon { color: rgb(var(--ad-warning)); opacity: 1; }
    .row .name { flex: 1; min-width: 0; font-size: var(--ad-fs-m); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .row .value { flex: none; font-size: var(--ad-fs-m); opacity: var(--ad-o2); font-variant-numeric: tabular-nums; white-space: nowrap; }
    .row.tap { cursor: pointer; }
    .row.tap:hover { background: rgba(var(--ad-on-surface), 0.04); }
    .row.off { opacity: 0.5; }
    .full { flex: 1 1 100%; display: flex; gap: 6px; flex-wrap: wrap; }
    /* Choices side by side, wrapping to a second row before a name gets cut */
    .segs { flex: 1 1 100%; display: grid; grid-template-columns: repeat(auto-fit, minmax(96px, 1fr)); gap: 6px; }
    .seg {
      all: unset; cursor: pointer; flex: 1 1 0; min-width: 0; text-align: center; padding: 8px 10px; border-radius: 10px; font-size: var(--ad-fs-s);
      background: rgba(var(--ad-on-surface), 0.06); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .seg.ask, .seg.ask[aria-pressed=true] { background: rgb(var(--ad-warning)); color: #fff; }
    .seg[aria-pressed=true] { background: rgb(var(--ad-primary)); color: rgb(var(--ad-on-primary)); font-weight: 500; }
    :host([paper]) .seg { border-radius: 8px; }
    select {
      flex: none; max-width: 55%; padding: 8px 10px; border: none; border-radius: 10px; font: inherit; font-size: var(--ad-fs-s);
      color: inherit; background: rgba(var(--ad-on-surface), 0.06);
    }
    input[type=range] { flex: 1 1 100%; accent-color: rgb(var(--ad-primary)); margin: 0; }
    .step { display: inline-flex; align-items: center; gap: 8px; }
    .step .value { min-width: 56px; text-align: center; opacity: 1; }
    .act {
      all: unset; cursor: pointer; flex: none; display: inline-flex; align-items: center; gap: 6px; padding: 7px 14px; border-radius: var(--ad-pill, 999px);
      font-size: var(--ad-fs-s); font-weight: 500; background: rgba(var(--ad-on-surface), 0.08); white-space: nowrap;
    }
    .act ha-icon { --mdc-icon-size: 16px; }
    .act.ask { background: rgb(var(--ad-warning)); color: #fff; }
    .act:disabled, .seg:disabled { opacity: 0.4; cursor: default; }
    .seg:focus-visible, .act:focus-visible, select:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
    :host([noir]) .row.wide:has(input[type=range])::after {
      content: ''; flex: 1 1 100%; height: 5px; margin: -6px 9px 0;
      background: repeating-linear-gradient(to right, rgba(var(--ad-on-surface), 0.42) 0 1px, transparent 1px 10%);
    }
    .switch {
      all: unset; cursor: pointer; flex: none; position: relative; width: 44px; height: 26px; border-radius: 13px;
      background: rgba(var(--ad-on-surface), 0.2); transition: background 0.2s ease;
    }
    .switch::after {
      content: ''; position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 50%; background: #fff;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3); transition: transform 0.2s ease;
    }
    .switch[aria-checked=true] { background: rgb(var(--ad-warning)); }
    .switch[aria-checked=true]::after { transform: translateX(18px); }
    .switch.ask { background: rgba(var(--ad-warning), 0.5); }
    .switch:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
    :host([paper]) .switch, :host([paper]) .switch::after { border-radius: 6px; }
    .hint { font-size: var(--ad-fs-xs); color: rgb(var(--ad-warning)); font-weight: 500; white-space: nowrap; }
    .foot { display: flex; justify-content: flex-end; }
    .foot button { all: unset; cursor: pointer; font-size: var(--ad-fs-s); opacity: var(--ad-o2); display: inline-flex; align-items: center; gap: 4px; }
    .foot button:hover { opacity: 1; }
    @media (prefers-reduced-motion: reduce) { .switch, .switch::after, .icon { transition: none; } }
  `, noirRange]

  getGridOptions() {
    return { columns: 12, rows: 'auto', min_columns: 6 }
  }

  getCardSize() {
    return 2
  }

  protected watched() {
    return this.config!.device.entities
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    window.clearTimeout(this.armTimer)
  }

  protected updated() {
    const dialog = this.renderRoot.querySelector<HTMLDialogElement>('dialog')
    if (!dialog) return
    if (this.open && !dialog.open) dialog.showModal()
    if (!this.open && dialog.open) dialog.close()
  }

  private get entities() {
    return this.config!.device.entities.map(id => this.hass!.states[id]).filter((e): e is HassEntity => !!e)
  }

  private get name() {
    return shortName(deviceLabel(this.hass!, this.config!.device.device), this.config!.area_name)
  }

  /** A setting's name without the device's and the room's name in front: "Kaffeemaschine Profil" → "Profil" */
  private rowName(e: HassEntity) {
    const own = shortName(shortName(entityName(e), deviceLabel(this.hass!, this.config!.device.device)), this.config!.area_name)
    return own || entityName(e)
  }

  /** First tap arms, a second within four seconds acts */
  private twice(key: string, act: () => void) {
    if (this.armed !== key) {
      this.armed = key
      window.clearTimeout(this.armTimer)
      this.armTimer = window.setTimeout(() => (this.armed = undefined), ARMED_FOR)
      return
    }
    this.armed = undefined
    window.clearTimeout(this.armTimer)
    act()
  }

  /** A switch asks as on its tile; the others switch at once */
  private flip(e: HassEntity) {
    const ask = switchAsk(e, this.hass)
    if (ask) return this.twice(`${e.entity_id}|flip`, () => this.toggle(e))
    this.toggle(e)
  }

  private select(e: HassEntity, option: string) {
    if (option === e.state) return
    const act = () => this.call(domainOf(e.entity_id), 'select_option', e.entity_id, { option })
    if (starts(this.hass!, e)) return this.twice(`${e.entity_id}|${option}`, act)
    act()
  }

  private setNumber(e: HassEntity, value: number) {
    if (!Number.isFinite(value)) return
    this.call(domainOf(e.entity_id), 'set_value', e.entity_id, { value })
  }

  private stop = (e: Event) => e.stopPropagation()

  /** The card's own button: pause what works, start what rests, switch the main switch */
  private mainAction(main: HassEntity | undefined) {
    if (!main || isUnavailable(main) || !this.canControl(main.entity_id)) return nothing
    const domain = domainOf(main.entity_id)
    const actions = ACTIONS[domain]
    if (actions) {
      // Working: pause it (a valve: close it); resting: start it
      const working = WORKING.has(main.state) || (domain === 'valve' && main.state === 'open')
      const action = actions[working ? 1 : 0]!
      return html`<button class="main-act" @pointerdown=${this.stop}
        @click=${(ev: Event) => { ev.stopPropagation(); this.call(domain, action.service, main.entity_id) }}>
        <ha-icon icon=${action.icon}></ha-icon>${t(this.hass, action.label)}</button>`
    }
    if (!SWITCHES.has(domain)) return nothing
    const key = `${main.entity_id}|flip`
    const armed = this.armed === key
    return html`<button class="main-act ${armed ? 'ask' : ''}" @pointerdown=${this.stop}
      @click=${(ev: Event) => { ev.stopPropagation(); this.flip(main) }}>
      <ha-icon icon="mdi:power"></ha-icon>${armed ? t(this.hass, main.state === 'on' ? 'off.ask' : 'on.ask') : t(this.hass, main.state === 'on' ? 'dev.switch_off' : 'dev.switch_on')}</button>`
  }

  /** Numbers that sum up the device, best first: power, temperature, progress, the rest; battery last */
  private cardReadings(entities: HassEntity[]) {
    const rank = (e: HassEntity) => {
      const cls = String(e.attributes.device_class ?? '')
      if (cls === 'battery') return 5
      if (cls === 'power') return 0
      if (cls === 'temperature') return 1
      if (e.attributes.unit_of_measurement === '%') return 2
      return 3
    }
    return entities
      .filter(e => domainOf(e.entity_id) === 'sensor' && !isUnavailable(e) && Number.isFinite(Number(e.state)) && e.state !== '')
      .sort((a, b) => rank(a) - rank(b))
      .slice(0, CARD_READINGS)
  }

  private renderControl(e: HassEntity): TemplateResult {
    const domain = domainOf(e.entity_id)
    const off = isUnavailable(e)
    const can = !off && this.canControl(e.entity_id)
    const name = this.rowName(e)
    const icon = html`<ha-icon icon=${iconOf(e)}></ha-icon>`
    const state = this.hass!.formatEntityState?.(e) ?? e.state

    if (SWITCHES.has(domain)) {
      const key = `${e.entity_id}|flip`
      const armed = this.armed === key
      return html`<div class="row ${isActive(e) ? 'on' : ''} ${off ? 'off' : ''}">${icon}
        <span class="name">${name}</span>
        ${armed ? html`<span class="hint">${t(this.hass, e.state === 'on' ? 'off.again' : 'on.again')}</span>` : nothing}
        ${can ? html`<button class="switch ${armed ? 'ask' : ''}" role="switch" aria-checked=${e.state === 'on'} aria-label=${name}
          @click=${() => this.flip(e)}></button>` : html`<span class="value">${state}</span>`}
      </div>`
    }
    if (CHOICES.has(domain)) {
      const options = (e.attributes.options as string[] | undefined) ?? []
      const label = (o: string) => {
        const formatted = this.hass!.formatEntityState?.({ ...e, state: o })
        if (formatted && formatted !== o) return formatted
        // Untranslated keys of an integration (dishcare_dishwasher_program_eco_50): their last part, readable
        if (!/^[a-z0-9_.]+$/.test(o) || !o.includes('_')) return o
        const raw = o.replace(/^.*program_/, '').replace(/[_.]/g, ' ').trim()
        return raw.charAt(0).toUpperCase() + raw.slice(1)
      }
      // The option waiting for its second tap, if any
      const prefix = `${e.entity_id}|`
      const asking = this.armed?.startsWith(prefix) ? this.armed.slice(prefix.length) : undefined
      const hint = asking !== undefined ? html`<span class="hint">${t(this.hass, 'dev.start_again', { program: label(asking) })}</span>` : nothing
      const segments = options.length <= MAX_SEGMENTS && options.every(o => label(o).length <= 14)
      if (segments) {
        return html`<div class="row wide ${off ? 'off' : ''}">${icon}<span class="name">${name}</span>${hint}
          <div class="segs">${options.map(o => html`<button class="seg ${o === asking ? 'ask' : ''}" aria-pressed=${o === e.state} ?disabled=${!can}
            @click=${() => this.select(e, o)}>${label(o)}</button>`)}</div>
        </div>`
      }
      // A list can't take a second tap: the choice waits for a start button beside it, and goes back when that times out
      return html`<div class="row ${off ? 'off' : ''}">${icon}<span class="name">${name}</span>
        <select aria-label=${name} ?disabled=${!can} .value=${live(asking ?? e.state)}
          @change=${(ev: Event) => this.select(e, (ev.target as HTMLSelectElement).value)}>
          ${options.map(o => html`<option value=${o} ?selected=${o === (asking ?? e.state)}>${label(o)}</option>`)}
        </select>
        ${asking !== undefined ? html`<button class="act ask" @click=${() => this.select(e, asking)}>${t(this.hass, 'dev.start')}</button>` : nothing}
      </div>`
    }
    if (NUMBERS.has(domain)) {
      const min = Number(e.attributes.min ?? 0)
      const max = Number(e.attributes.max ?? 100)
      const step = Number(e.attributes.step ?? 1)
      const value = Number(e.state)
      const unit = String(e.attributes.unit_of_measurement ?? '')
      const digits = Number.isInteger(step) ? 0 : String(step).split('.')[1]?.length ?? 1
      const shown = Number.isFinite(value) ? `${this.number(value, digits)}${unit ? ` ${unit}` : ''}` : '–'
      const slider = e.attributes.mode !== 'box' && (max - min) / step <= 1000
      if (slider) {
        return html`<div class="row wide ${off ? 'off' : ''}">${icon}<span class="name">${name}</span><span class="value">${shown}</span>
          <input type="range" min=${min} max=${max} step=${step} .value=${String(Number.isFinite(value) ? value : min)} ?disabled=${!can}
            aria-label=${name} @change=${(ev: Event) => this.setNumber(e, Number((ev.target as HTMLInputElement).value))}>
        </div>`
      }
      return html`<div class="row ${off ? 'off' : ''}">${icon}<span class="name">${name}</span>
        <span class="step">
          <button class="btn" aria-label="−" ?disabled=${!can || value - step < min} @click=${() => this.setNumber(e, Math.max(min, value - step))}><ha-icon icon="mdi:minus"></ha-icon></button>
          <span class="value">${shown}</span>
          <button class="btn" aria-label="+" ?disabled=${!can || value + step > max} @click=${() => this.setNumber(e, Math.min(max, value + step))}><ha-icon icon="mdi:plus"></ha-icon></button>
        </span>
      </div>`
    }
    if (BUTTONS.has(domain)) {
      const key = `${e.entity_id}|press`
      const armed = this.armed === key
      return html`<div class="row ${off ? 'off' : ''}">${icon}<span class="name">${name}</span>
        <button class="act ${armed ? 'ask' : ''}" ?disabled=${!can}
          @click=${() => this.twice(key, () => this.call(domain, 'press', e.entity_id))}>${t(this.hass, armed ? 'run.again' : 'dev.press')}</button>
      </div>`
    }
    const actions = ACTIONS[domain]
    if (actions) {
      return html`<div class="row wide ${busy(e) ? 'on' : ''} ${off ? 'off' : ''}">${icon}
        <span class="name">${name}</span><span class="value">${state}</span>
        <div class="full">${actions.map(a => html`<button class="act" ?disabled=${!can} @click=${() => this.call(domain, a.service, e.entity_id)}>
          <ha-icon icon=${a.icon}></ha-icon>${t(this.hass, a.label)}</button>`)}</div>
      </div>`
    }
    // Text, time, water heater: what it is, HA's dialog to change it
    return this.renderReading(e)
  }

  private renderReading(e: HassEntity) {
    const { value, unit } = this.value(e)
    return html`<div class="row tap ${isActive(e) && domainOf(e.entity_id) === 'binary_sensor' ? 'on' : ''}" role="button" tabindex="0"
      @click=${() => this.moreInfo(e.entity_id)} @keydown=${(ev: KeyboardEvent) => ev.key === 'Enter' && this.moreInfo(e.entity_id)}>
      <ha-icon icon=${iconOf(e)}></ha-icon><span class="name">${this.rowName(e)}</span>
      <span class="value">${value}${unit ? ` ${unit}` : ''}</span>
    </div>`
  }

  private renderSheet(main: HassEntity | undefined, entities: HassEntity[]) {
    const controls = entities.filter(e => !['sensor', 'binary_sensor'].includes(domainOf(e.entity_id)))
    const readings = entities.filter(e => ['sensor', 'binary_sensor'].includes(domainOf(e.entity_id)))
    const status = this.config!.status ?? (main ? this.hass!.formatEntityState?.(main) ?? main.state : undefined)
    const admin = this.hass!.user?.is_admin
    return html`<dialog aria-label=${this.name} @close=${() => this.shut()}
      @click=${(ev: Event) => ev.target === ev.currentTarget && this.shut()}>
      ${this.open ? html`<div class="sheet">
        <header class=${main && busy(main) ? 'on' : ''}>
          <span class="icon"><ha-icon icon=${main ? iconOf(main) : 'mdi:devices'}></ha-icon></span>
          <span class="text"><span class="title">${this.name}</span>${status ? html`<span class="status">${status}</span>` : nothing}</span>
          <button class="close" aria-label=${t(this.hass, 'popup.close')} @click=${() => this.shut()}><ha-icon icon="mdi:close"></ha-icon></button>
        </header>
        <div class="body">
          ${controls.length ? html`<section class="group"><h4>${t(this.hass, 'dev.settings')}</h4><div class="rows">${controls.map(e => this.renderControl(e))}</div></section>` : nothing}
          ${readings.length ? html`<section class="group"><h4>${t(this.hass, 'dev.readings')}</h4><div class="rows">${readings.map(e => this.renderReading(e))}</div></section>` : nothing}
          ${admin ? html`<div class="foot"><button @click=${() => this.openDevicePage()}><ha-icon icon="mdi:cog-outline"></ha-icon>${t(this.hass, 'dev.in_ha')}</button></div>` : nothing}
        </div>
      </div>` : nothing}
    </dialog>`
  }

  private shut() {
    if (!this.open) return
    this.open = false
    this.dispatchEvent(new CustomEvent('closed'))
  }

  private openDevicePage() {
    this.shut()
    history.pushState(null, '', `/config/devices/device/${this.config!.device.device}`)
    window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }))
  }

  protected render() {
    const entities = this.entities
    const main = this.hass!.states[this.config!.device.main ?? '']
    if (this.config!.window_only) return this.renderSheet(main, entities)
    const on = !!main && busy(main)
    const status = main ? this.hass!.formatEntityState?.(main) ?? main.state : undefined
    const settings = entities.filter(e => !['sensor', 'binary_sensor'].includes(domainOf(e.entity_id))).length
    const readings = this.cardReadings(entities)
    return html`<div class="card ${on ? 'on' : ''}" role="button" tabindex="0" aria-haspopup="dialog" aria-label=${this.name}
      @click=${() => (this.open = true)} @keydown=${(ev: KeyboardEvent) => ev.key === 'Enter' && ev.target === ev.currentTarget && (this.open = true)}>
      <div class="head">
        <span class="icon"><ha-icon icon=${main ? iconOf(main) : 'mdi:devices'}></ha-icon></span>
        <span class="text"><span class="title">${this.name}</span>${status ? html`<span class="status">${status}</span>` : nothing}</span>
        ${this.mainAction(main)}
      </div>
      ${readings.length ? html`<div class="readings">${readings.map(e => {
        const { value, unit } = this.value(e)
        return html`<span class="reading"><b>${value}${unit ? html`<small>${unit}</small>` : nothing}</b><span>${this.rowName(e)}</span></span>`
      })}</div>` : nothing}
      <span class="more">${t(this.hass, 'dev.n_settings', { n: settings })}<ha-icon icon="mdi:chevron-right"></ha-icon></span>
    </div>
    ${this.renderSheet(main, entities)}`
  }
}
