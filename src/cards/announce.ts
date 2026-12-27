// The announcement window: a text, the speakers it goes to (by room, all of them or a whole floor), the volume,
// and "Send". Texts used often are one tap away. It opens on the "Announcement" button in Home's scenes row and
// closes once the text went out; the speakers picked last are picked again next time. Speakers that cannot be
// reached are left out.
import { css, html, nothing } from 'lit'
import { BaseCard, type BaseConfig } from './base'
import { t } from '../i18n'
import { announceCalls, byRoom, floorsOf, languageName, translateMessage, translationOf, type AnnounceSettings, type AnnounceSpeaker } from '../announce'
import { isUnavailable } from '../presentation'
import { noirRange } from '../styles/noir'
import { tokens } from '../styles/tokens'

export interface AnnounceCardConfig extends BaseConfig {
  announce: AnnounceSettings
}

/** The event the button sends to open the window */
export const ANNOUNCE_EVENT = 'ad-announce'
/** The event the window sends when the speakers picked changed, so the button can tell how many */
export const ANNOUNCE_PICKED_EVENT = 'ad-announce-picked'
const STORE = 'ad-announce-speakers'
/** "Sent" stays this long before the window closes */
const SENT_FOR = 1_200
/** Longer when it was translated, to read what was said */
const SENT_TRANSLATED_FOR = 4_000

/** The speakers picked last, as kept in this browser */
export function pickedSpeakers(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? '[]')
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

type Status = 'idle' | 'translating' | 'sending' | 'sent' | 'failed'

export class AdAnnounce extends BaseCard<AnnounceCardConfig> {
  static properties = {
    ...BaseCard.properties, shown: { state: true }, text: { state: true }, picked: { state: true }, volume: { state: true }, status: { state: true },
    language: { state: true }, translated: { state: true },
  }
  shown = false
  text = ''
  picked = new Set<string>()
  volume?: number
  status: Status = 'idle'
  /** The language it is read out in; '' = as typed */
  language = ''
  /** What was read out, when it was translated */
  translated?: string
  private statusTimer?: number

  private onOpen = () => this.open()
  private onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && this.shown) this.close()
  }

  static styles = [tokens, noirRange, css`
    :host { position: fixed; inset: 0; z-index: 10; display: none; }
    :host([open]) { display: block; }
    .veil { position: absolute; inset: 0; background: rgba(0, 0, 0, 0.55); animation: fade 0.25s ease both; }
    .sheet {
      position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
      width: min(620px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); height: auto;
      display: flex; flex-direction: column; gap: 12px; padding: 16px;
      animation: rise 0.3s cubic-bezier(0.22, 1, 0.36, 1) both;
    }
    @keyframes fade { from { opacity: 0; } }
    @keyframes rise { from { opacity: 0; transform: translate(-50%, calc(-50% + 16px)); } }
    @media (prefers-reduced-motion: reduce) { .veil, .sheet { animation: none; } }
    header { display: flex; align-items: center; gap: 12px; }
    header > ha-icon { --mdc-icon-size: 26px; color: rgb(var(--ad-primary)); }
    .title { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .title strong { font-size: var(--ad-fs-l); font-weight: 600; white-space: nowrap; }
    .title span { font-size: var(--ad-fs-s); opacity: var(--ad-o2); }
    .close { all: unset; box-sizing: border-box; flex: none; width: 44px; height: 44px; display: grid; place-items: center; border-radius: 50%;
      cursor: pointer; background: rgba(var(--ad-on-surface), 0.08); }
    .close:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
    .body { overflow: auto; display: flex; flex-direction: column; gap: 12px; min-height: 0; margin: 0 -4px; padding: 2px 4px; }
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
      all: unset; box-sizing: border-box; display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 6px 12px;
      border-radius: 18px; cursor: pointer; font-size: var(--ad-fs-s); background: rgba(var(--ad-on-surface), 0.07);
    }
    .chip ha-icon { --mdc-icon-size: 16px; }
    .chip:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
    .chip[aria-pressed=true] { background: rgba(var(--ad-primary), 0.2); color: rgb(var(--ad-primary)); font-weight: 500; }
    .chip[disabled] { opacity: 0.4; pointer-events: none; }
    .preset { font-style: italic; }
    .rooms { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 170px), 1fr)); gap: 10px 14px; }
    .room { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    .room > span { font-size: var(--ad-fs-xs); font-weight: 600; opacity: var(--ad-o3); }
    .volume { display: flex; align-items: center; gap: 8px; }
    .volume ha-icon { --mdc-icon-size: 18px; opacity: var(--ad-o2); flex: none; }
    .volume input { flex: 1; min-width: 0; accent-color: rgb(var(--ad-primary)); }
    .volume .value { min-width: 44px; text-align: right; font-size: var(--ad-fs-s); font-variant-numeric: tabular-nums; opacity: var(--ad-o2); }
    .said { margin: 0; display: flex; gap: 8px; align-items: flex-start; font-size: var(--ad-fs-m); font-style: italic; }
    .said ha-icon { --mdc-icon-size: 18px; color: rgb(var(--ad-primary)); flex: none; margin-top: 1px; }
    .none { font-size: var(--ad-fs-s); opacity: var(--ad-o2); }
  `]

  setConfig(config: AnnounceCardConfig) {
    if (!config?.announce?.speakers?.length) throw new Error('announce.speakers required')
    super.setConfig(config)
    this.volume ??= config.announce.volume
  }

  connectedCallback() {
    super.connectedCallback()
    window.addEventListener(ANNOUNCE_EVENT, this.onOpen)
    window.addEventListener('keydown', this.onKey)
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    window.removeEventListener(ANNOUNCE_EVENT, this.onOpen)
    window.removeEventListener('keydown', this.onKey)
    window.clearTimeout(this.statusTimer)
    this.shown = false
  }

  open() {
    if (!this.config) return
    window.clearTimeout(this.statusTimer)
    // The speakers picked last time, those still offered
    this.picked = new Set(pickedSpeakers().filter(id => this.config!.announce.speakers.some(s => s.entity === id)))
    this.status = 'idle'
    // Each announcement starts in the language it is typed in, so a Spanish one is never sent by mistake
    this.language = ''
    this.translated = undefined
    this.shown = true
    // Straight to typing
    void this.updateComplete.then(() => this.renderRoot.querySelector('textarea')?.focus())
  }

  close() {
    window.clearTimeout(this.statusTimer)
    this.shown = false
  }

  protected watched() {
    return this.shown && this.config ? this.config.announce.speakers.map(s => s.entity) : []
  }

  protected updated() {
    this.toggleAttribute('open', this.shown)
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
    window.dispatchEvent(new CustomEvent(ANNOUNCE_PICKED_EVENT))
  }

  private async send() {
    const a = this.config!.announce
    const speakers = a.speakers.filter(s => this.picked.has(s.entity) && this.usable(s))
    const volume = speakers.some(s => s.ma) ? this.volume : undefined
    if (!announceCalls(speakers, this.text, a.tts, volume).length || this.status === 'translating' || this.status === 'sending') return
    window.clearTimeout(this.statusTimer)
    this.translated = undefined
    try {
      let message = this.text
      if (this.language && a.ai_task && this.hass!.callWS) {
        this.status = 'translating'
        const translated = translationOf(await this.hass!.callWS(translateMessage(message, this.language, a.ai_task)))
        if (!translated) throw new Error('no translation')
        message = translated
      }
      this.status = 'sending'
      await Promise.all(announceCalls(speakers, message, a.tts, volume).map(c => this.hass!.callService(c.domain, c.service, c.data, c.target)))
      this.status = 'sent'
      this.text = ''
      if (this.language) this.translated = message
      this.statusTimer = window.setTimeout(() => this.close(), this.translated ? SENT_TRANSLATED_FOR : SENT_FOR)
    } catch (err) {
      console.warn('harmony-strategy: announcement failed', err)
      this.status = 'failed'
      this.statusTimer = window.setTimeout(() => { this.status = 'idle' }, 3000)
    }
  }

  private chip(label: string, pressed: boolean, onClick: () => void, icon?: string) {
    return html`<button class="chip" aria-pressed=${pressed} @click=${onClick}>
      ${icon ? html`<ha-icon icon=${icon}></ha-icon>` : nothing}${label}</button>`
  }

  protected render() {
    if (!this.shown || !this.config || !this.hass) return nothing
    const hass = this.hass
    const a = this.config.announce
    // Speakers that cannot be reached right now are not offered
    const usable = a.speakers.filter(s => this.usable(s))
    const chosen = usable.filter(s => this.picked.has(s.entity))
    const all = usable.length > 0 && chosen.length === usable.length
    const presets = a.presets ?? [t(hass, 'an.preset_food'), t(hass, 'an.preset_down'), t(hass, 'an.preset_bed')]
    const busy = this.status === 'translating' || this.status === 'sending'
    const canSend = !!this.text.trim() && chosen.length > 0 && !busy
    const languages = a.languages ?? []
    const sub = chosen.length ? t(hass, chosen.length === 1 ? 'an.to_one' : 'an.to_n', { n: chosen.length }) : t(hass, 'an.pick')
    const label = this.status === 'translating' ? t(hass, 'an.translating') : this.status === 'sending' ? t(hass, 'an.sending') : this.status === 'sent' ? t(hass, 'an.sent')
      : this.status === 'failed' ? t(hass, 'an.failed') : t(hass, 'an.send')
    const icon = this.status === 'sent' ? 'mdi:check' : this.status === 'failed' ? 'mdi:alert-circle-outline' : 'mdi:send'
    const withMa = chosen.some(s => s.ma)
    return html`<div class="veil" @click=${() => this.close()}></div>
      <div class="sheet card" role="dialog" aria-modal="true" aria-label=${t(hass, 'an.title')}>
        <header>
          <ha-icon icon="mdi:bullhorn-outline"></ha-icon>
          <div class="title"><strong>${t(hass, 'an.title')}</strong><span>${sub}</span></div>
          <button class="close" aria-label=${t(hass, 'popup.close')} @click=${() => this.close()}><ha-icon icon="mdi:close"></ha-icon></button>
        </header>
        <div class="compose">
          <textarea rows="1" maxlength="500" .value=${this.text} placeholder=${t(hass, 'an.placeholder')} aria-label=${t(hass, 'an.title')}
            @input=${(e: Event) => { this.text = (e.target as HTMLTextAreaElement).value }}
            @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); void this.send() } }}></textarea>
          <button class="send ${this.status}" ?disabled=${!canSend && this.status === 'idle'} @click=${() => this.send()}>
            <ha-icon icon=${icon}></ha-icon>${label}</button>
        </div>
        <div class="body">
          ${this.translated ? html`<p class="said"><ha-icon icon="mdi:translate"></ha-icon>${this.translated}</p>` : nothing}
          ${languages.length ? html`<div class="row" role="group" aria-label=${t(hass, 'an.language')}>
            ${this.chip(t(hass, 'an.as_typed'), !this.language, () => { this.language = '' }, 'mdi:translate-off')}
            ${languages.map(l => this.chip(languageName(l, hass.language), this.language === l, () => { this.language = l }, this.language === l ? 'mdi:translate' : undefined))}
          </div>` : nothing}
          <div class="row">${presets.map(p => html`<button class="chip preset" @click=${() => { this.text = p }}>${p}</button>`)}</div>
          ${usable.length ? html`
            <div class="row">
              ${this.chip(t(hass, 'an.all'), all, () => this.pick(usable.map(s => s.entity), !all), 'mdi:home-sound-out-outline')}
              ${floorsOf(usable).map(floor => {
                const ids = usable.filter(s => s.floor === floor).map(s => s.entity)
                const on = ids.every(id => this.picked.has(id))
                return this.chip(floor, on, () => this.pick(ids, !on), 'mdi:stairs')
              })}
            </div>
            <div class="rooms">${byRoom(usable).map(([room, speakers]) => html`<div class="room">
              <span>${room || t(hass, 'other_rooms')}</span>
              <div class="row">${speakers.map(s => this.chip(s.name, this.picked.has(s.entity), () => this.pick([s.entity], !this.picked.has(s.entity)), 'mdi:speaker'))}</div>
            </div>`)}</div>` : html`<span class="none">${t(hass, 'an.none')}</span>`}
          ${withMa ? html`<div class="volume">
            <ha-icon icon="mdi:volume-high"></ha-icon>
            <input type="range" min="0" max="100" step="5" .value=${String(this.volume ?? 0)} aria-label=${t(hass, 'mu.volume')}
              @input=${(e: Event) => { this.volume = Number((e.target as HTMLInputElement).value) || undefined }}>
            <span class="value">${this.volume ? `${this.volume} %` : t(hass, 'an.volume_own')}</span>
          </div>` : nothing}
        </div>
      </div>`
  }
}
