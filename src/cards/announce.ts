// Announcements as one card on Home: a text, the speakers it goes to (by room, all of them or a whole floor), the
// volume, and "Send". Texts used often are one tap away. The speakers picked last are picked again next time.
import { css, html, nothing } from 'lit'
import { BaseCard, type BaseConfig } from './base'
import { t } from '../i18n'
import { announceCalls, byRoom, floorsOf, type AnnounceSettings, type AnnounceSpeaker } from '../announce'
import { isUnavailable } from '../presentation'
import { noirRange } from '../styles/noir'
import { tokens } from '../styles/tokens'

interface AnnounceCardConfig extends BaseConfig {
  announce: AnnounceSettings
}

const STORE = 'ad-announce-speakers'
type Status = 'idle' | 'sending' | 'sent' | 'failed'

export class AdAnnounce extends BaseCard<AnnounceCardConfig> {
  static properties = { ...BaseCard.properties, text: { state: true }, picked: { state: true }, volume: { state: true }, status: { state: true } }
  text = ''
  picked = new Set<string>()
  volume?: number
  status: Status = 'idle'
  private statusTimer?: number

  static styles = [tokens, noirRange, css`
    :host { display: block; }
    .card { display: flex; flex-direction: column; gap: 12px; padding: 14px 16px; height: auto; }
    .head { display: flex; align-items: center; gap: 12px; }
    .icon { flex: none; width: 40px; height: 40px; display: grid; place-items: center; border-radius: 50%;
      background: rgba(var(--ad-primary), 0.16); color: rgb(var(--ad-primary)); }
    .title { font-size: var(--ad-fs-m); font-weight: 500; }
    .sub { font-size: var(--ad-fs-s); opacity: var(--ad-o2); }
    .compose { display: flex; gap: 8px; align-items: flex-end; }
    textarea {
      flex: 1; min-width: 0; box-sizing: border-box; padding: 10px 12px; border: none; border-radius: 12px; resize: none;
      font: inherit; font-size: var(--ad-fs-m); line-height: 20px; color: inherit; background: rgba(var(--ad-on-surface), 0.06);
      field-sizing: content; min-height: 44px; max-height: 140px;
    }
    textarea:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 0; }
    .send {
      all: unset; box-sizing: border-box; flex: none; display: inline-flex; align-items: center; gap: 6px; height: 44px; padding: 0 16px;
      border-radius: 22px; cursor: pointer; font-weight: 500; background: rgb(var(--ad-primary)); color: rgb(var(--ad-on-primary));
    }
    .send:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
    .send[disabled] { opacity: 0.4; pointer-events: none; }
    .send.sent { background: rgb(var(--ad-success)); color: #fff; }
    .send.failed { background: rgb(var(--ad-error)); color: #fff; }
    .row { display: flex; flex-wrap: wrap; gap: 6px; }
    .chip {
      all: unset; box-sizing: border-box; display: inline-flex; align-items: center; gap: 6px; min-height: 34px; padding: 6px 12px;
      border-radius: 17px; cursor: pointer; font-size: var(--ad-fs-s); background: rgba(var(--ad-on-surface), 0.07);
    }
    .chip ha-icon { --mdc-icon-size: 16px; }
    .chip:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
    .chip[aria-pressed=true] { background: rgba(var(--ad-primary), 0.2); color: rgb(var(--ad-primary)); font-weight: 500; }
    .chip[disabled] { opacity: 0.4; pointer-events: none; }
    .preset { font-style: italic; }
    .rooms { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr)); gap: 10px 16px; }
    .room { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    .room > span { font-size: var(--ad-fs-xs); font-weight: 600; opacity: var(--ad-o3); }
    .volume { display: flex; align-items: center; gap: 8px; }
    .volume ha-icon { --mdc-icon-size: 18px; opacity: var(--ad-o2); flex: none; }
    .volume input { flex: 1; min-width: 0; accent-color: rgb(var(--ad-primary)); }
    .volume .value { width: 40px; text-align: right; font-size: var(--ad-fs-s); font-variant-numeric: tabular-nums; opacity: var(--ad-o2); }
  `]

  setConfig(config: AnnounceCardConfig) {
    if (!config?.announce?.speakers?.length) throw new Error('announce.speakers required')
    super.setConfig(config)
    this.volume ??= config.announce.volume
    // The speakers picked last time, those still offered
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) ?? '[]') as string[]
      this.picked = new Set(saved.filter(id => config.announce.speakers.some(s => s.entity === id)))
    } catch { /* no storage: nothing picked */ }
  }

  getGridOptions() {
    return { columns: 'full', rows: 'auto' }
  }

  getCardSize() {
    return 4
  }

  protected watched() {
    return this.config!.announce.speakers.map(s => s.entity)
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    window.clearTimeout(this.statusTimer)
  }

  private usable(s: AnnounceSpeaker) {
    const entity = this.hass!.states[s.entity]
    return !!entity && !isUnavailable(entity) && this.canControl(s.entity)
  }

  private pick(ids: string[], on: boolean) {
    const next = new Set(this.picked)
    for (const id of ids) on ? next.add(id) : next.delete(id)
    this.picked = next
    try { localStorage.setItem(STORE, JSON.stringify([...next])) } catch { /* not kept */ }
  }

  private async send() {
    const a = this.config!.announce
    const speakers = a.speakers.filter(s => this.picked.has(s.entity) && this.usable(s))
    const calls = announceCalls(speakers, this.text, a.tts, speakers.some(s => s.ma) ? this.volume : undefined)
    if (!calls.length || this.status === 'sending') return
    this.status = 'sending'
    window.clearTimeout(this.statusTimer)
    try {
      await Promise.all(calls.map(c => this.hass!.callService(c.domain, c.service, c.data, c.target)))
      this.status = 'sent'
      this.text = ''
    } catch (err) {
      console.warn('auto-dashboard: announcement failed', err)
      this.status = 'failed'
    }
    this.statusTimer = window.setTimeout(() => { this.status = 'idle' }, 3000)
  }

  private chip(label: string, pressed: boolean, onClick: () => void, options: { icon?: string; disabled?: boolean } = {}) {
    return html`<button class="chip" aria-pressed=${pressed} ?disabled=${!!options.disabled} @click=${onClick}>
      ${options.icon ? html`<ha-icon icon=${options.icon}></ha-icon>` : nothing}${label}</button>`
  }

  protected render() {
    if (!this.config || !this.hass) return nothing
    const hass = this.hass
    const a = this.config.announce
    const usable = a.speakers.filter(s => this.usable(s))
    const chosen = usable.filter(s => this.picked.has(s.entity))
    const all = usable.length > 0 && chosen.length === usable.length
    const presets = a.presets ?? [t(hass, 'an.preset_food'), t(hass, 'an.preset_down'), t(hass, 'an.preset_bed')]
    const canSend = !!this.text.trim() && chosen.length > 0 && this.status !== 'sending'
    const sub = chosen.length ? t(hass, chosen.length === 1 ? 'an.to_one' : 'an.to_n', { n: chosen.length }) : t(hass, 'an.pick')
    const label = this.status === 'sending' ? t(hass, 'an.sending') : this.status === 'sent' ? t(hass, 'an.sent')
      : this.status === 'failed' ? t(hass, 'an.failed') : t(hass, 'an.send')
    const icon = this.status === 'sent' ? 'mdi:check' : this.status === 'failed' ? 'mdi:alert-circle-outline' : 'mdi:send'
    const withMa = chosen.some(s => s.ma)
    return html`<div class="card">
      <div class="head">
        <span class="icon"><ha-icon icon="mdi:bullhorn-outline"></ha-icon></span>
        <span><div class="title">${t(hass, 'an.title')}</div><div class="sub">${sub}</div></span>
      </div>
      <div class="compose">
        <textarea rows="1" maxlength="500" .value=${this.text} placeholder=${t(hass, 'an.placeholder')} aria-label=${t(hass, 'an.title')}
          @input=${(e: Event) => { this.text = (e.target as HTMLTextAreaElement).value }}
          @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); void this.send() } }}></textarea>
        <button class="send ${this.status}" ?disabled=${!canSend && this.status === 'idle'} @click=${() => this.send()}>
          <ha-icon icon=${icon}></ha-icon>${label}</button>
      </div>
      <div class="row">${presets.map(p => html`<button class="chip preset" @click=${() => { this.text = p }}>${p}</button>`)}</div>
      <div class="row">
        ${this.chip(t(hass, 'an.all'), all, () => this.pick(usable.map(s => s.entity), !all), { icon: 'mdi:home-sound-out-outline', disabled: !usable.length })}
        ${floorsOf(usable).map(floor => {
          const ids = usable.filter(s => s.floor === floor).map(s => s.entity)
          const on = ids.every(id => this.picked.has(id))
          return this.chip(floor, on, () => this.pick(ids, !on), { icon: 'mdi:stairs' })
        })}
      </div>
      <div class="rooms">${byRoom(a.speakers).map(([room, speakers]) => html`<div class="room">
        <span>${room || t(hass, 'other_rooms')}</span>
        <div class="row">${speakers.map(s => this.chip(s.name, this.picked.has(s.entity) && this.usable(s), () => this.pick([s.entity], !this.picked.has(s.entity)),
          { icon: 'mdi:speaker', disabled: !this.usable(s) }))}</div>
      </div>`)}</div>
      ${withMa ? html`<div class="volume">
        <ha-icon icon="mdi:volume-high"></ha-icon>
        <input type="range" min="0" max="100" step="5" .value=${String(this.volume ?? 0)} aria-label=${t(hass, 'mu.volume')}
          @input=${(e: Event) => { this.volume = Number((e.target as HTMLInputElement).value) || undefined }}>
        <span class="value">${this.volume ? `${this.volume} %` : t(hass, 'an.volume_own')}</span>
      </div>` : nothing}
    </div>`
  }
}
