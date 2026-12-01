// The good-night window: what is still on or open, by kind, each with the tap that puts it right, then the button
// that runs the night scene and arms the alarm. It opens on the "Good night" button in the scenes row (a window
// event), over whatever page is showing; the nav bar puts one into HA's tree, like the quick search.
// "Leave home" opens the same window for leaving: one button switches it all off after HA took a snapshot,
// optionally locks, closes the covers and arms the alarm away, and "Undo" brings back what the snapshot kept.
import { css, html, nothing } from 'lit'
import { BaseCard, type BaseConfig } from './base'
import { tokens } from '../styles/tokens'
import { t, type Key } from '../i18n'
import { domainOf, entityIcon, entityName, isUnavailable } from '../presentation'
import { groupOf } from '../model'
import {
  LEAVE_SCENE, armService, leaveTargets, nightAlarm, nightCheck, nightFixes, snapshotOf,
  type CheckMode, type GoodNightSettings, type NightFix, type NightItem, type NightSection,
} from '../good-night'

export interface GoodNightConfig extends BaseConfig {
  good_night: GoodNightSettings
}

/** The event the button sends to open the window */
export const GOOD_NIGHT_EVENT = 'ad-good-night'
/** "Sleep well" stays this long before the window closes */
const DONE_FOR = 2_500
/** After leaving, "Undo" stays this long */
const UNDO_FOR = 60_000
/** scene.create's id for the snapshot before leaving */
const LEAVE_SCENE_ID = LEAVE_SCENE.slice('scene.'.length)

const FIX_LABEL: Record<string, Key> = {
  turn_off: 'night.off', close_cover: 'night.close', lock: 'night.lock', media_pause: 'night.pause',
}

export class AdGoodNight extends BaseCard<GoodNightConfig> {
  static properties = {
    ...BaseCard.properties, shown: { state: true }, mode: { state: true }, arm: { state: true }, code: { state: true }, phase: { state: true }, error: { state: true },
    lock: { state: true }, closeCovers: { state: true }, snapshot: { state: true },
  }

  shown = false
  mode: CheckMode = 'night'
  /** Arm the alarm with the scene, or on leaving */
  arm = true
  code = ''
  phase: 'check' | 'busy' | 'done' | 'undone' = 'check'
  error = ''
  /** Leaving: lock the doors, close the covers too */
  lock = true
  closeCovers = false
  /** Leaving took a snapshot to undo */
  snapshot = false
  private doneTimer?: number

  private onOpen = (e: Event) => this.open((e as CustomEvent<{ mode?: CheckMode } | undefined>).detail?.mode ?? 'night')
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

  open(mode: CheckMode = 'night') {
    if (!this.config) return
    window.clearTimeout(this.doneTimer)
    this.shown = true
    this.mode = mode
    this.phase = 'check'
    this.error = ''
    this.code = ''
    // At night the alarm goes on by default; away only when ticked, as someone may still be home
    this.arm = mode === 'night'
    this.lock = true
    this.closeCovers = false
    this.snapshot = false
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
    const alarm = nightAlarm(this.hass, s, this.mode)
    return [...this.shownIds, LEAVE_SCENE, ...this.sections.flatMap(x => x.items.map(i => i.entity)), ...(alarm ? [alarm.entity] : []), ...(s.scene ? [s.scene] : [])]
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
    return Promise.allSettled([...calls.values()].map(({ fix, ids }) => this.call(fix.domain, fix.service, ids)))
  }

  /** The alarm is armed with the scene: there is one, it isn't armed yet, the box is ticked and the user may */
  private arming() {
    const alarm = nightAlarm(this.hass!, this.config!.good_night, this.mode)
    return alarm && this.arm && !alarm.armed && this.canControl(alarm.entity) ? alarm : undefined
  }

  /** What leaving switches: lights and what plays, the doors and covers when ticked, what the user may switch */
  private leaving(sections: NightSection[]) {
    return leaveTargets(sections, { covers: this.closeCovers, locks: this.lock }).filter(i => this.canControl(i.entity))
  }

  /** Snapshot first, then everything off at once, the doors locked, the alarm armed away; "Undo" stays a minute */
  private async leave() {
    const targets = this.leaving(this.sections)
    const keep = snapshotOf(targets)
    const alarm = this.arming()
    this.phase = 'busy'
    this.error = ''
    try {
      // HA keeps the house as it is now, so Undo can put it back
      if (keep.length) await this.hass!.callService('scene', 'create', { scene_id: LEAVE_SCENE_ID, snapshot_entities: keep })
      this.snapshot = keep.length > 0
      await this.fixAll(targets)
      if (alarm) await this.call('alarm_control_panel', armService(alarm.mode), alarm.entity, alarm.code && this.code ? { code: this.code } : {})
    } catch (e) {
      this.phase = 'check'
      this.error = t(this.hass, 'night.failed', { error: (e as { message?: string })?.message ?? String(e) })
      return
    }
    this.phase = 'done'
    this.doneTimer = window.setTimeout(() => this.close(), UNDO_FOR)
  }

  /** Back as it was before leaving: lights, music and covers; locks and the alarm stay as they are */
  private async undo() {
    window.clearTimeout(this.doneTimer)
    try {
      await this.hass!.callService('scene', 'turn_on', {}, { entity_id: LEAVE_SCENE })
    } catch (e) {
      this.error = t(this.hass, 'night.failed', { error: (e as { message?: string })?.message ?? String(e) })
      return
    }
    this.phase = 'undone'
    this.doneTimer = window.setTimeout(() => this.close(), DONE_FOR)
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
    // Leaving does it all with one button; the list only shows what it will find
    return html`<li>
      <ha-icon icon=${entity.attributes.icon ?? entityIcon(entity)}></ha-icon>
      <span class="text"><span class="name">${item.name ?? entityName(entity)}</span>${state}</span>
      ${item.fix && this.mode === 'night' ? html`<button class="fix" ?disabled=${disabled} @click=${() => this.fix(item)}>${t(this.hass,
        groupOf(entity) === 'awning' ? 'night.retract' : FIX_LABEL[item.fix.service] ?? 'night.off')}</button>` : nothing}
    </li>`
  }

  private section(s: NightSection) {
    const fixable = s.items.filter(i => i.fix)
    return html`<section>
      <h3><span>${t(this.hass, `night.${s.key}` as Key)}</span><span class="n">${s.items.length}</span>
        ${fixable.length > 1 && this.mode === 'night' ? html`<button class="link" @click=${() => this.fixAll(fixable)}>${t(this.hass, `night.all_${s.key}` as Key)}</button>` : nothing}
      </h3>
      <ul>${s.items.map(i => this.row(i, s.key))}</ul>
    </section>`
  }

  /** Leaving: lock the doors and close the covers too, each when there is something to do */
  private leaveOptions(sections: NightSection[]) {
    const count = (key: NightSection['key']) => sections.find(x => x.key === key)?.items.filter(i => i.fix && this.canControl(i.entity)).length ?? 0
    const box = (label: string, checked: boolean, set: (v: boolean) => void) => html`<label class="toggle">
      <input type="checkbox" .checked=${checked} @change=${(e: Event) => set((e.target as HTMLInputElement).checked)}><span>${label}</span></label>`
    const locks = count('locks')
    const covers = count('covers')
    return html`
      ${locks ? html`<div class="option"><ha-icon icon="mdi:lock-outline"></ha-icon>${box(t(this.hass, 'leave.lock', { n: locks }), this.lock, v => { this.lock = v })}</div>` : nothing}
      ${covers ? html`<div class="option"><ha-icon icon="mdi:window-shutter"></ha-icon>${box(t(this.hass, 'leave.covers', { n: covers }), this.closeCovers, v => { this.closeCovers = v })}</div>` : nothing}`
  }

  private alarmRow() {
    const alarm = nightAlarm(this.hass!, this.config!.good_night, this.mode)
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
    .alarm > ha-icon, .option > ha-icon { --mdc-icon-size: 22px; color: rgb(var(--ad-primary)); }
    .option { display: flex; align-items: center; gap: 10px; font-size: var(--ad-fs-s); }
    .option + .option, .option + .alarm { padding-top: 0; }
    .restore { justify-content: center; }
    .undo { min-height: 56px; border-radius: 16px; display: flex; align-items: center; justify-content: center; gap: 10px;
      background: rgba(var(--ad-on-surface), 0.08); font-size: var(--ad-fs-m); font-weight: 600; }
    .undo ha-icon { --mdc-icon-size: 22px; }
    .calm .done-actions { display: flex; flex-direction: column; gap: 8px; width: 100%; margin-top: 12px; }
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
    const leave = this.mode === 'leave'
    const sections = this.sections
    this.shownIds = sections.flatMap(x => x.items.map(i => i.entity))
    const fixes = leave ? [] : nightFixes(sections)
    const open = sections.reduce((n, x) => n + x.items.length, 0)
    const alarm = this.arming()
    const scene = !leave && s.scene ? this.hass.states[s.scene] : undefined
    const targets = leave ? this.leaving(sections) : []
    const mode = alarm ? t(this.hass, 'night.alarm_on', { mode: t(this.hass, `night.mode_${alarm.mode}` as Key) }) : ''
    const doing = leave
      ? [targets.length ? t(this.hass, targets.length === 1 ? 'leave.what_one' : 'leave.what', { n: targets.length }) : '', mode].filter(Boolean)
      : [scene ? entityName(scene) : '', mode].filter(Boolean)
    const title = t(this.hass, leave ? 'leave.title' : 'night.title')
    const icon = leave ? 'mdi:home-export-outline' : 'mdi:weather-night'
    const sheet = (content: unknown) => html`<div class="veil" @click=${() => this.close()}></div>
      <div class="sheet card" role="dialog" aria-modal="true" aria-label=${title}>${content}</div>`

    if (this.phase === 'undone') return sheet(html`<div class="calm"><ha-icon icon="mdi:restore"></ha-icon><strong>${t(this.hass, 'leave.undone')}</strong></div>`)
    if (this.phase === 'done' && !leave) return sheet(html`<div class="calm"><ha-icon icon=${icon}></ha-icon><strong>${t(this.hass, 'night.sleep_well')}</strong></div>`)
    if (this.phase === 'done') {
      return sheet(html`<div class="calm">
        <ha-icon icon="mdi:check-circle-outline"></ha-icon><strong>${t(this.hass, 'leave.done')}</strong>
        <div class="done-actions">
          ${this.error ? html`<span class="error">${this.error}</span>` : nothing}
          ${this.snapshot ? html`<button class="undo" @click=${() => this.undo()}><ha-icon icon="mdi:undo-variant"></ha-icon><span>${t(this.hass, 'leave.undo')}</span></button>` : nothing}
          <button class="go" @click=${() => this.close()}><span>${t(this.hass, 'night.done')}</span></button>
        </div>
      </div>`)
    }
    // Home again: what leaving switched off last time can come back
    const restore = leave && this.hass.states[LEAVE_SCENE]
    return sheet(html`
        <header>
          <ha-icon icon=${icon}></ha-icon>
          <div class="title"><strong>${title}</strong>
            <span>${open ? t(this.hass, open === 1 ? 'night.open_one' : 'night.open', { n: open }) : t(this.hass, 'night.all_set')}</span></div>
          <button class="close" aria-label=${t(this.hass, 'popup.close')} @click=${() => this.close()}><ha-icon icon="mdi:close"></ha-icon></button>
        </header>
        ${fixes.length > 1 ? html`<button class="all" @click=${() => this.fixAll(fixes)}>
          <ha-icon icon="mdi:check-all"></ha-icon><span>${t(this.hass, 'night.fix_all')}</span><span class="n">${fixes.length}</span></button>` : nothing}
        ${restore ? html`<button class="all restore" @click=${() => this.undo()}>
          <ha-icon icon="mdi:restore"></ha-icon><span>${t(this.hass, 'leave.restore')}</span></button>` : nothing}
        <div class="body">
          ${sections.length ? sections.map(x => this.section(x))
            : html`<div class="calm"><ha-icon icon="mdi:check-circle-outline"></ha-icon><span>${t(this.hass, 'night.nothing')}</span></div>`}
        </div>
        <footer>
          ${leave ? this.leaveOptions(sections) : nothing}
          ${this.alarmRow()}
          ${this.error ? html`<span class="error">${this.error}</span>` : nothing}
          <button class="go" ?disabled=${this.phase === 'busy' || (!!alarm?.code && !this.code)}
            @click=${() => (!doing.length ? this.close() : leave ? this.leave() : this.goodNight())}>
            <span>${doing.length ? title : t(this.hass, 'night.done')}</span>
            ${doing.length ? html`<small>${doing.join(' · ')}</small>` : nothing}
          </button>
        </footer>`)
  }
}
