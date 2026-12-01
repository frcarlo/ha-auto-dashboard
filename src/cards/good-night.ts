// The good-night window: what is still on or open, by kind, each with the tap that puts it right, then the button
// that runs the night scene and arms the alarm. It opens on the "Good night" button in the scenes row (a window
// event), over whatever page is showing; the nav bar puts one into HA's tree, like the quick search.
import { css, html, nothing } from 'lit'
import { BaseCard, type BaseConfig } from './base'
import { tokens } from '../styles/tokens'
import { t, type Key } from '../i18n'
import { domainOf, entityIcon, entityName, isUnavailable } from '../presentation'
import { groupOf } from '../model'
import { armService, nightAlarm, nightCheck, nightFixes, type GoodNightSettings, type NightFix, type NightItem, type NightSection } from '../good-night'

export interface GoodNightConfig extends BaseConfig {
  good_night: GoodNightSettings
}

/** The event the button sends to open the window */
export const GOOD_NIGHT_EVENT = 'ad-good-night'
/** "Sleep well" stays this long before the window closes */
const DONE_FOR = 2_500

const FIX_LABEL: Record<string, Key> = {
  turn_off: 'night.off', close_cover: 'night.close', lock: 'night.lock', media_pause: 'night.pause',
}

export class AdGoodNight extends BaseCard<GoodNightConfig> {
  static properties = { ...BaseCard.properties, shown: { state: true }, arm: { state: true }, code: { state: true }, phase: { state: true }, error: { state: true } }

  shown = false
  /** Arm the alarm with the scene */
  arm = true
  code = ''
  phase: 'check' | 'busy' | 'done' = 'check'
  error = ''
  private doneTimer?: number

  private onOpen = () => this.open()
  private onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && this.shown) this.close()
  }

  connectedCallback() {
    super.connectedCallback()
    window.addEventListener(GOOD_NIGHT_EVENT, this.onOpen)
    window.addEventListener('keydown', this.onKey)
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    window.removeEventListener(GOOD_NIGHT_EVENT, this.onOpen)
    window.removeEventListener('keydown', this.onKey)
    this.close()
  }

  open() {
    if (!this.config) return
    window.clearTimeout(this.doneTimer)
    this.shown = true
    this.phase = 'check'
    this.error = ''
    this.code = ''
    this.arm = true
  }

  close() {
    window.clearTimeout(this.doneTimer)
    this.shown = false
  }

  private get sections(): NightSection[] {
    return this.hass && this.config ? nightCheck(this.hass, this.config.good_night) : []
  }

  /** What the last render showed: a light switched off has left the list, and its change must still redraw it */
  private shownIds: string[] = []

  protected watched() {
    if (!this.shown || !this.hass || !this.config) return []
    const s = this.config.good_night
    const alarm = nightAlarm(this.hass, s)
    return [...this.shownIds, ...this.sections.flatMap(x => x.items.map(i => i.entity)), ...(alarm ? [alarm.entity] : []), ...(s.scene ? [s.scene] : [])]
  }

  protected updated() {
    this.toggleAttribute('open', this.shown)
  }

  private fix(item: NightItem) {
    if (item.fix) void this.call(item.fix.domain, item.fix.service, item.entity)?.catch(() => undefined)
  }

  /** Every fix at once, one call per service: all lights off together, all covers down together */
  private fixAll(items: NightItem[]) {
    const calls = new Map<string, { fix: NightFix; ids: string[] }>()
    for (const item of items) {
      if (!item.fix || !this.canControl(item.entity) || this.waiting(item.entity)) continue
      const key = `${item.fix.domain}.${item.fix.service}`
      calls.get(key)?.ids.push(item.entity) ?? calls.set(key, { fix: item.fix, ids: [item.entity] })
    }
    for (const { fix, ids } of calls.values()) void this.call(fix.domain, fix.service, ids)?.catch(() => undefined)
  }

  /** The alarm is armed with the scene: there is one, it isn't armed yet, the box is ticked and the user may */
  private arming() {
    const alarm = nightAlarm(this.hass!, this.config!.good_night)
    return alarm && this.arm && !alarm.armed && this.canControl(alarm.entity) ? alarm : undefined
  }

  /** The night scene and the alarm; then "sleep well" and the window closes */
  private async goodNight() {
    const s = this.config!.good_night
    const alarm = this.arming()
    this.phase = 'busy'
    this.error = ''
    try {
      if (alarm) {
        await this.call('alarm_control_panel', armService(alarm.mode), alarm.entity, alarm.code && this.code ? { code: this.code } : {})
      }
      if (s.scene && this.hass!.states[s.scene]) await this.call(domainOf(s.scene), 'turn_on', s.scene)
    } catch (e) {
      this.phase = 'check'
      this.error = t(this.hass, 'night.failed', { error: (e as { message?: string })?.message ?? String(e) })
      return
    }
    this.phase = 'done'
    this.doneTimer = window.setTimeout(() => this.close(), DONE_FOR)
  }

  private row(item: NightItem, key: NightSection['key']) {
    const entity = this.hass!.states[item.entity]
    if (!entity) return nothing
    // The heading says it is on or open; an appliance tells what it does
    const said = key === 'appliances' ? this.hass!.formatEntityState?.(entity) ?? entity.state : ''
    const state = this.noAnswer(item.entity) ? html`<span class="state failed">${t(this.hass, 'wait.failed')}</span>`
      : this.waiting(item.entity) ? html`<span class="state busy">${t(this.hass, 'wait.switching')}</span>`
      : html`<span class="state">${[item.area, said].filter(Boolean).join(' · ')}</span>`
    const disabled = isUnavailable(entity) || !this.canControl(item.entity) || this.waiting(item.entity)
    return html`<li>
      <ha-icon icon=${entity.attributes.icon ?? entityIcon(entity)}></ha-icon>
      <span class="text"><span class="name">${item.name ?? entityName(entity)}</span>${state}</span>
      ${item.fix ? html`<button class="fix" ?disabled=${disabled} @click=${() => this.fix(item)}>${t(this.hass,
        groupOf(entity) === 'awning' ? 'night.retract' : FIX_LABEL[item.fix.service] ?? 'night.off')}</button>` : nothing}
    </li>`
  }

  private section(s: NightSection) {
    const fixable = s.items.filter(i => i.fix)
    return html`<section>
      <h3><span>${t(this.hass, `night.${s.key}` as Key)}</span><span class="n">${s.items.length}</span>
        ${fixable.length > 1 ? html`<button class="link" @click=${() => this.fixAll(fixable)}>${t(this.hass, `night.all_${s.key}` as Key)}</button>` : nothing}
      </h3>
      <ul>${s.items.map(i => this.row(i, s.key))}</ul>
    </section>`
  }

  private alarmRow() {
    const alarm = nightAlarm(this.hass!, this.config!.good_night)
    if (!alarm) return nothing
    const name = entityName(this.hass!.states[alarm.entity])
    if (alarm.armed) return html`<div class="alarm"><ha-icon icon="mdi:shield-check"></ha-icon><span>${t(this.hass, 'night.armed', { name })}</span></div>`
    const disabled = !this.canControl(alarm.entity)
    return html`<div class="alarm">
      <ha-icon icon="mdi:shield-moon-outline"></ha-icon>
      <label class="toggle"><input type="checkbox" .checked=${this.arm && !disabled} ?disabled=${disabled} @change=${(e: Event) => { this.arm = (e.target as HTMLInputElement).checked }}>
        <span>${t(this.hass, 'night.arm', { name, mode: t(this.hass, `night.mode_${alarm.mode}` as Key) })}</span></label>
      ${alarm.code && this.arm && !disabled ? html`<input class="code" type="password" inputmode="numeric" autocomplete="off" aria-label=${t(this.hass, 'night.code')}
        placeholder=${t(this.hass, 'night.code')} .value=${this.code} @input=${(e: Event) => { this.code = (e.target as HTMLInputElement).value }}>` : nothing}
    </div>`
  }

  static styles = [tokens, css`
    :host { position: fixed; inset: 0; z-index: 10; display: none; }
    :host([open]) { display: block; }
    .veil { position: absolute; inset: 0; background: rgba(0, 0, 0, 0.55); animation: fade 0.25s ease both; }
    .sheet {
      position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
      width: min(620px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); height: auto;
      display: flex; flex-direction: column; gap: 14px; padding: 16px;
      animation: rise 0.3s cubic-bezier(0.22, 1, 0.36, 1) both;
    }
    @keyframes fade { from { opacity: 0; } }
    @keyframes rise { from { opacity: 0; transform: translate(-50%, calc(-50% + 16px)); } }
    @media (prefers-reduced-motion: reduce) { .veil, .sheet { animation: none; } }
    button { all: unset; box-sizing: border-box; cursor: pointer; -webkit-tap-highlight-color: transparent; }
    button:focus-visible, input:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
    button[disabled] { opacity: 0.4; cursor: default; }
    header { display: flex; align-items: center; gap: 12px; }
    header > ha-icon { --mdc-icon-size: 26px; color: rgb(var(--ad-primary)); }
    .title { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .title strong { font-size: var(--ad-fs-l); font-weight: 600; white-space: nowrap; }
    .all { min-height: 48px; border-radius: 14px; display: flex; align-items: center; justify-content: center; gap: 8px;
      background: rgba(var(--ad-primary), 0.14); color: rgb(var(--ad-primary)); font-size: var(--ad-fs-m); font-weight: 600; }
    .all:hover { background: rgba(var(--ad-primary), 0.2); }
    .all ha-icon { --mdc-icon-size: 20px; }
    .all .n { font-variant-numeric: tabular-nums; opacity: 0.7; font-weight: 500; }
    .title span { font-size: var(--ad-fs-s); opacity: var(--ad-o2); }
    .close { width: 44px; height: 44px; display: grid; place-items: center; border-radius: 50%; background: rgba(var(--ad-on-surface), 0.08); }
    .body { overflow: auto; display: flex; flex-direction: column; gap: 14px; min-height: 0; margin: 0 -4px; padding: 0 4px; }
    section { display: flex; flex-direction: column; gap: 4px; }
    h3 { margin: 0; display: flex; align-items: center; gap: 8px; font-size: var(--ad-fs-s); font-weight: 600; opacity: 0.9; }
    h3 .n { font-variant-numeric: tabular-nums; opacity: var(--ad-o2); font-weight: 500; }
    h3 .link { margin-left: auto; }
    .link { padding: 6px 10px; border-radius: 10px; font-size: var(--ad-fs-s); font-weight: 500; color: rgb(var(--ad-primary)); }
    .link:hover { background: rgba(var(--ad-primary), 0.1); }
    ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
    li { display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 4px 4px 4px 8px; border-radius: 14px; background: rgba(var(--ad-on-surface), 0.04); }
    li > ha-icon { --mdc-icon-size: 22px; opacity: var(--ad-o2); flex: none; }
    .text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
    .name { font-size: var(--ad-fs-m); font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .state { font-size: var(--ad-fs-xs); opacity: var(--ad-o2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .state.busy { color: rgb(var(--ad-warning)); opacity: 1; }
    .state.failed { color: rgb(var(--ad-error)); opacity: 1; }
    .fix { flex: none; min-width: 96px; min-height: 44px; padding: 0 14px; border-radius: 12px; display: grid; place-items: center;
      background: rgba(var(--ad-on-surface), 0.08); font-size: var(--ad-fs-s); font-weight: 600; }
    .fix:hover { background: rgba(var(--ad-on-surface), 0.12); }
    .calm { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 24px 0 12px; text-align: center; }
    .calm ha-icon { --mdc-icon-size: 44px; color: rgb(var(--ad-success)); }
    .calm span { font-size: var(--ad-fs-m); opacity: var(--ad-o2); }
    footer { display: flex; flex-direction: column; gap: 10px; padding-top: 4px; border-top: 1px solid rgba(var(--ad-on-surface), 0.08); }
    .alarm { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; padding-top: 8px; font-size: var(--ad-fs-s); }
    .alarm > ha-icon { --mdc-icon-size: 22px; color: rgb(var(--ad-primary)); }
    .toggle { flex: 1; display: flex; align-items: center; gap: 10px; cursor: pointer; min-height: 44px; }
    .toggle input { width: 20px; height: 20px; accent-color: rgb(var(--ad-primary)); margin: 0; }
    .code { all: unset; box-sizing: border-box; width: 140px; min-height: 44px; padding: 0 12px; border-radius: 12px;
      background: rgba(var(--ad-on-surface), 0.07); font-size: var(--ad-fs-m); letter-spacing: 0.2em; }
    .go { min-height: 56px; border-radius: 16px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
      background: rgb(var(--ad-primary)); color: rgb(var(--ad-on-primary)); font-size: var(--ad-fs-m); font-weight: 600; text-align: center; padding: 6px 16px; }
    .go small { font-size: var(--ad-fs-xs); font-weight: 500; opacity: 0.85; }
    .error { font-size: var(--ad-fs-s); color: rgb(var(--ad-error)); }
  `]

  protected render() {
    if (!this.shown || !this.hass || !this.config) return nothing
    const s = this.config.good_night
    const sections = this.sections
    this.shownIds = sections.flatMap(x => x.items.map(i => i.entity))
    const fixes = nightFixes(sections)
    const open = sections.reduce((n, x) => n + x.items.length, 0)
    const alarm = this.arming()
    const scene = s.scene ? this.hass.states[s.scene] : undefined
    const doing = [scene ? entityName(scene) : '', alarm ? t(this.hass, 'night.alarm_on', { mode: t(this.hass, `night.mode_${alarm.mode}` as Key) }) : ''].filter(Boolean)
    const title = t(this.hass, 'night.title')
    if (this.phase === 'done') {
      return html`<div class="veil" @click=${() => this.close()}></div>
        <div class="sheet card" role="dialog" aria-modal="true" aria-label=${title}>
          <div class="calm"><ha-icon icon="mdi:weather-night"></ha-icon><strong>${t(this.hass, 'night.sleep_well')}</strong></div>
        </div>`
    }
    return html`
      <div class="veil" @click=${() => this.close()}></div>
      <div class="sheet card" role="dialog" aria-modal="true" aria-label=${title}>
        <header>
          <ha-icon icon="mdi:weather-night"></ha-icon>
          <div class="title"><strong>${title}</strong>
            <span>${open ? t(this.hass, open === 1 ? 'night.open_one' : 'night.open', { n: open }) : t(this.hass, 'night.all_set')}</span></div>
          <button class="close" aria-label=${t(this.hass, 'popup.close')} @click=${() => this.close()}><ha-icon icon="mdi:close"></ha-icon></button>
        </header>
        ${fixes.length > 1 ? html`<button class="all" @click=${() => this.fixAll(fixes)}>
          <ha-icon icon="mdi:check-all"></ha-icon><span>${t(this.hass, 'night.fix_all')}</span><span class="n">${fixes.length}</span></button>` : nothing}
        <div class="body">
          ${sections.length ? sections.map(x => this.section(x))
            : html`<div class="calm"><ha-icon icon="mdi:check-circle-outline"></ha-icon><span>${t(this.hass, 'night.nothing')}</span></div>`}
        </div>
        <footer>
          ${this.alarmRow()}
          ${this.error ? html`<span class="error">${this.error}</span>` : nothing}
          <button class="go" ?disabled=${this.phase === 'busy' || (!!alarm?.code && !this.code)}
            @click=${() => (doing.length ? this.goodNight() : this.close())}>
            <span>${doing.length ? title : t(this.hass, 'night.done')}</span>
            ${doing.length ? html`<small>${doing.join(' · ')}</small>` : nothing}
          </button>
        </footer>
      </div>`
  }
}
