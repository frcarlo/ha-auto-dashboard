// "Arrange" on a room page: a window with the room's groups and their tiles as on the page, in the same order.
// A tile is dragged by its grip within its group, a group by the grip at its name; arrow keys on a grip move it
// too. "Done" keeps the order for this user (their own settings, see personal.ts) and builds the page again.
import { LitElement, css, html, nothing } from 'lit'
import { t, type Key } from '../i18n'
import { entityIcon, entityName, shortName } from '../presentation'
import { loadPersonal, savePersonal, type PersonalSettings } from '../personal'
import type { GroupKey, HomeAssistant } from '../types'

export type ArrangeGroups = [GroupKey, string[]][]

export interface ArrangeConfig {
  area: string
  dashboard: string
  groups: ArrangeGroups
}

type Drag = { kind: 'tile' | 'group'; group: number; index: number; pointer: number }

export class AdArrange extends LitElement {
  static properties = {
    hass: { attribute: false },
    config: { attribute: false },
    open: { type: Boolean, reflect: true },
    groups: { state: true },
    drag: { state: true },
    busy: { state: true },
    error: { state: true },
    custom: { state: true },
  }

  hass?: HomeAssistant
  config?: ArrangeConfig
  open = false
  groups: ArrangeGroups = []
  drag?: Drag
  busy = false
  /** Why the order could not be kept, shown above the buttons */
  error = ''
  /** The user has an order of their own for this room, which "reset" removes */
  custom = false

  // No tokens of its own: the colors come down from the room header around it, dark or light
  static styles = [css`
    :host { display: contents; }
    dialog {
      border: none; padding: 0; border-radius: 20px; width: min(640px, calc(100vw - 24px)); max-height: calc(100dvh - 24px);
      box-sizing: border-box; background: var(--ad-surface); color: rgb(var(--ad-on-surface)); box-shadow: 0 16px 48px rgba(0, 0, 0, 0.35);
      font-family: inherit;
    }
    :host([paper]) dialog { border-radius: 12px; }
    dialog::backdrop { background: rgba(0, 0, 0, 0.45); }
    .sheet { display: flex; flex-direction: column; max-height: calc(100dvh - 24px); }
    header { display: flex; align-items: center; gap: 12px; padding: 16px 16px 4px 20px; }
    header h2 { flex: 1; margin: 0; font-size: var(--ad-fs-l); font-weight: 500; }
    .hint { margin: 0; padding: 0 20px 12px; font-size: var(--ad-fs-s); opacity: var(--ad-o2); }
    .close { all: unset; cursor: pointer; width: 40px; height: 40px; display: grid; place-items: center; border-radius: 50%; }
    .close:hover { background: rgba(var(--ad-on-surface), 0.08); }
    .body { overflow-y: auto; padding: 4px 20px 16px; display: flex; flex-direction: column; gap: 10px; overscroll-behavior: contain; }
    .group { border-radius: 16px; padding: 8px 10px 10px; background: rgba(var(--ad-on-surface), 0.04); transition: box-shadow 0.15s ease; }
    :host([paper]) .group { border-radius: 8px; background: none; box-shadow: inset 0 0 0 1px var(--ad-edge); }
    .group.lifted { box-shadow: 0 0 0 2px rgb(var(--ad-primary)); }
    .ghead { display: flex; align-items: center; gap: 6px; min-height: 36px; font-weight: 500; }
    .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 6px; }
    .tile {
      display: flex; align-items: center; gap: 6px; min-width: 0; padding: 4px 10px 4px 2px; min-height: 44px; box-sizing: border-box;
      border-radius: 12px; background: var(--ad-surface); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08); transition: box-shadow 0.15s ease, transform 0.15s ease;
    }
    :host([paper]) .tile { border-radius: 8px; box-shadow: inset 0 0 0 1px var(--ad-edge); }
    .tile.lifted { box-shadow: 0 0 0 2px rgb(var(--ad-primary)), 0 6px 16px rgba(0, 0, 0, 0.18); transform: scale(1.03); }
    .tile ha-icon.kind { --mdc-icon-size: 18px; flex: none; opacity: var(--ad-o2); }
    .tile span { min-width: 0; font-size: var(--ad-fs-s); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    /* The grip: the one place a drag starts, so the rest of the window still scrolls under a finger */
    .grip {
      all: unset; flex: none; width: 32px; height: 36px; display: grid; place-items: center; border-radius: 8px;
      cursor: grab; touch-action: none; opacity: 0.55;
    }
    .grip:hover { opacity: 1; background: rgba(var(--ad-on-surface), 0.06); }
    .grip:focus-visible { outline: 2px solid rgb(var(--ad-primary)); opacity: 1; }
    .grip ha-icon { --mdc-icon-size: 20px; }
    :host([dragging]) .grip { cursor: grabbing; }
    footer { display: flex; align-items: center; gap: 8px; padding: 12px 20px 16px; border-top: 1px solid rgba(var(--ad-on-surface), 0.08); }
    footer .fill { flex: 1; }
    .error { margin: 0; padding: 8px 20px; font-size: var(--ad-fs-s); color: rgb(var(--ad-error)); }
    .btn-text {
      all: unset; cursor: pointer; padding: 9px 16px; border-radius: var(--ad-pill, 999px); font-size: var(--ad-fs-s); font-weight: 500;
      background: rgba(var(--ad-on-surface), 0.07);
    }
    .btn-text.primary { background: rgb(var(--ad-primary)); color: rgb(var(--ad-on-primary)); }
    .btn-text.quiet { background: none; opacity: var(--ad-o2); }
    .btn-text:disabled { opacity: 0.5; cursor: default; }
    .btn-text:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
    @media (prefers-reduced-motion: reduce) { .tile, .group { transition: none; } }
  `]

  protected willUpdate(changed: Map<string, unknown>) {
    if (changed.has('open') && this.open && this.config) {
      this.groups = this.config.groups.map(([key, ids]) => [key, [...ids]])
      void this.loadCustom()
    }
  }

  protected updated() {
    const dialog = this.renderRoot.querySelector('dialog')
    if (!dialog) return
    if (this.open && !dialog.open) dialog.showModal()
    if (!this.open && dialog.open) dialog.close()
  }

  private async loadCustom() {
    const own = await loadPersonal(this.hass!, this.config!.dashboard)
    this.custom = !!own?.room_order?.[this.config!.area]
  }

  private close() {
    this.drag = undefined
    this.open = false
    this.dispatchEvent(new CustomEvent('closed'))
  }

  /** Moves a tile within its group, or a group among the groups */
  private move(kind: Drag['kind'], group: number, from: number, to: number) {
    const groups = this.groups.map(([key, ids]): [GroupKey, string[]] => [key, [...ids]])
    const list = kind === 'group' ? groups : groups[group]![1]
    if (to < 0 || to >= list.length || to === from) return false
    const [item] = list.splice(from, 1)
    ;(list as unknown[]).splice(to, 0, item)
    this.groups = groups
    return true
  }

  private down(e: PointerEvent, kind: Drag['kind'], group: number, index: number) {
    if (e.button !== 0) return
    e.preventDefault()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    this.drag = { kind, group, index, pointer: e.pointerId }
    this.toggleAttribute('dragging', true)
  }

  private moveTo(e: PointerEvent) {
    const drag = this.drag
    if (!drag || e.pointerId !== drag.pointer) return
    const root = this.renderRoot as ShadowRoot
    const under = root.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null
    if (drag.kind === 'tile') {
      const tile = under?.closest<HTMLElement>('[data-tile]')
      if (!tile || Number(tile.dataset.group) !== drag.group) return
      const to = Number(tile.dataset.tile)
      if (this.move('tile', drag.group, drag.index, to)) this.drag = { ...drag, index: to }
    } else {
      const group = under?.closest<HTMLElement>('[data-group]')
      if (!group) return
      const to = Number(group.dataset.group)
      if (this.move('group', 0, drag.index, to)) this.drag = { ...drag, group: to, index: to }
    }
    this.autoScroll(e.clientY)
  }

  /** Near the window's top or bottom edge while dragging, the list scrolls along */
  private autoScroll(y: number) {
    const body = this.renderRoot.querySelector<HTMLElement>('.body')
    if (!body) return
    const box = body.getBoundingClientRect()
    if (y < box.top + 40) body.scrollTop -= 12
    else if (y > box.bottom - 40) body.scrollTop += 12
  }

  private up(e: PointerEvent) {
    if (!this.drag || e.pointerId !== this.drag.pointer) return
    this.drag = undefined
    this.toggleAttribute('dragging', false)
  }

  /** Arrow keys on a grip: up/left earlier, down/right later */
  private key(e: KeyboardEvent, kind: Drag['kind'], group: number, index: number) {
    const step = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : 0
    if (!step) return
    e.preventDefault()
    if (!this.move(kind, group, index, index + step)) return
    // The grip keeps the focus at its new place
    void this.updateComplete.then(() => {
      const selector = kind === 'group' ? `[data-group="${index + step}"] .ghead .grip` : `[data-group="${group}"] [data-tile="${index + step}"] .grip`
      this.renderRoot.querySelector<HTMLElement>(selector)?.focus()
    })
  }

  private async save(reset = false) {
    const hass = this.hass!
    const { area, dashboard } = this.config!
    this.busy = true
    this.error = ''
    try {
      if (!hass.callWS) throw new Error('no websocket')
      const own = (await loadPersonal(hass, dashboard)) ?? {}
      const rooms = { ...(own.room_order ?? {}) }
      const order = { group_order: this.groups.map(([key]) => key), order: this.groups.flatMap(([, ids]) => ids) }
      if (reset) delete rooms[area]
      else rooms[area] = order
      const next: PersonalSettings = { ...own, room_order: rooms }
      if (!Object.keys(rooms).length) delete next.room_order
      await savePersonal(hass, dashboard, Object.keys(next).length ? next : null)
      // Read back: only an order HA really keeps is worth reloading for
      const kept = (await loadPersonal(hass, dashboard))?.room_order?.[area]
      if (reset ? kept : JSON.stringify(kept) !== JSON.stringify(order)) throw new Error('not kept')
      // The dashboard is built once per load, so it is built again with the new order
      location.reload()
    } catch (e) {
      console.warn('harmony-strategy: arranging was not saved', e)
      this.error = t(hass, 'arr.error', { error: (e as Error)?.message ?? String(e) })
      this.busy = false
    }
  }

  private tileName(id: string) {
    const entity = this.hass!.states[id]
    const areaName = this.hass!.areas[this.config!.area]?.name
    return shortName(entityName(entity, id), areaName)
  }

  protected render() {
    if (!this.config || !this.hass) return nothing
    const hass = this.hass
    const lifted = this.drag
    return html`<dialog aria-label=${t(hass, 'arr.title')} @close=${() => this.open && this.close()}
      @pointermove=${this.moveTo} @pointerup=${this.up} @pointercancel=${this.up}>
      ${this.open ? html`<div class="sheet">
        <header>
          <h2>${t(hass, 'arr.title')} · ${hass.areas[this.config.area]?.name ?? ''}</h2>
          <button class="close" aria-label=${t(hass, 'popup.close')} @click=${() => this.close()}><ha-icon icon="mdi:close"></ha-icon></button>
        </header>
        <p class="hint">${t(hass, 'arr.hint')}</p>
        <div class="body">
          ${this.groups.map(([key, ids], g) => html`<section class="group ${lifted?.kind === 'group' && lifted.index === g ? 'lifted' : ''}" data-group=${g}>
            <div class="ghead">
              ${this.groups.length > 1 ? html`<button class="grip" aria-label=${t(hass, 'arr.move', { name: t(hass, `group.${key}` as Key) })}
                @pointerdown=${(e: PointerEvent) => this.down(e, 'group', g, g)} @keydown=${(e: KeyboardEvent) => this.key(e, 'group', g, g)}>
                <ha-icon icon="mdi:drag"></ha-icon></button>` : nothing}
              ${t(hass, `group.${key}` as Key)}
            </div>
            <div class="tiles">${ids.map((id, i) => html`<div class="tile ${lifted?.kind === 'tile' && lifted.group === g && lifted.index === i ? 'lifted' : ''}" data-group=${g} data-tile=${i}>
              ${ids.length > 1 ? html`<button class="grip" aria-label=${t(hass, 'arr.move', { name: this.tileName(id) })}
                @pointerdown=${(e: PointerEvent) => this.down(e, 'tile', g, i)} @keydown=${(e: KeyboardEvent) => this.key(e, 'tile', g, i)}>
                <ha-icon icon="mdi:drag"></ha-icon></button>` : html`<span style="width: 8px"></span>`}
              <ha-icon class="kind" icon=${(hass.states[id]?.attributes.icon as string | undefined) ?? entityIcon(hass.states[id])}></ha-icon>
              <span>${this.tileName(id)}</span>
            </div>`)}</div>
          </section>`)}
        </div>
        ${this.error ? html`<p class="error" role="alert">${this.error}</p>` : nothing}
        <footer>
          ${this.custom ? html`<button class="btn-text quiet" ?disabled=${this.busy} @click=${() => this.save(true)}>${t(hass, 'arr.reset')}</button>` : nothing}
          <span class="fill"></span>
          <button class="btn-text" ?disabled=${this.busy} @click=${() => this.close()}>${t(hass, 'arr.cancel')}</button>
          <button class="btn-text primary" ?disabled=${this.busy} @click=${() => this.save()}>${t(hass, 'arr.done')}</button>
        </footer>
      </div>` : nothing}
    </dialog>`
  }
}
