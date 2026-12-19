// A voice satellite as one card: what the assistant does now (ready, listening, thinking, answering), whether its
// microphone is off, its player with what it plays, play/pause and volume, its running timers, and a tap away its
// settings (wake word, assistant, sensitivity) and readings in the dashboard's settings window.
import { css, html, nothing } from 'lit'
import { BaseCard, type BaseConfig } from './base'
import { t, type Key } from '../i18n'
import { deviceLabel } from '../devices'
import { shortName } from '../presentation'
import { listTimerLeft, voiceTimers } from '../timer-lists'
import type { Satellite } from '../satellites'
import { noirRange } from '../styles/noir'
import { tokens } from '../styles/tokens'
import type { HassEntity } from '../types'

interface SatelliteCardConfig extends BaseConfig {
  satellite: Satellite
  area_name?: string
}

const STATES = ['idle', 'listening', 'processing', 'responding']
const ICON: Record<string, string> = {
  idle: 'mdi:microphone-message', listening: 'mdi:microphone', processing: 'mdi:dots-horizontal-circle-outline', responding: 'mdi:account-voice',
}
/** media_player supported_features bits */
const F = { PAUSE: 1, VOLUME_SET: 4, PLAY: 16384 }

export class AdSatellite extends BaseCard<SatelliteCardConfig> {
  static properties = { ...BaseCard.properties, settingsOpen: { state: true }, now: { state: true } }
  settingsOpen = false
  now = Date.now()
  private tick?: number

  static styles = [tokens, noirRange, css`
    :host { display: block; height: 100%; }
    .card { display: flex; flex-direction: column; gap: 14px; padding: 14px 16px; }
    .head { display: flex; align-items: center; gap: 12px; min-width: 0; cursor: pointer; border-radius: 12px; }
    .head:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
    .icon { position: relative; flex: none; width: 44px; height: 44px; display: grid; place-items: center; border-radius: 50%;
      background: rgba(var(--ad-on-surface), 0.07); transition: background 0.3s ease, color 0.3s ease; }
    .icon ha-icon { --mdc-icon-size: 22px; }
    .active .icon { background: rgba(var(--ad-primary), 0.18); color: rgb(var(--ad-primary)); }
    /* Listening and answering: a ring that breathes */
    .active .icon::after { content: ''; position: absolute; inset: -4px; border-radius: 50%; border: 2px solid rgba(var(--ad-primary), 0.5);
      animation: breathe 1.6s ease-in-out infinite; }
    @keyframes breathe { 0%, 100% { transform: scale(0.94); opacity: 0.9; } 50% { transform: scale(1.08); opacity: 0.25; } }
    @media (prefers-reduced-motion: reduce) { .active .icon::after { animation: none; } }
    .muted .icon { background: rgba(var(--ad-error), 0.16); color: rgb(var(--ad-error)); }
    .text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .title { font-size: var(--ad-fs-m); font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .status { font-size: var(--ad-fs-s); opacity: var(--ad-o2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .more { display: inline-flex; align-items: center; gap: 2px; font-size: var(--ad-fs-s); opacity: var(--ad-o2); white-space: nowrap; }
    .more ha-icon { --mdc-icon-size: 16px; }

    .player { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .player .np { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; cursor: pointer; }
    .player .np .t { font-size: var(--ad-fs-s); font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .player .np .a { font-size: var(--ad-fs-xs, 0.75rem); opacity: var(--ad-o2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .btn { all: unset; box-sizing: border-box; flex: none; width: 36px; height: 36px; display: grid; place-items: center; border-radius: 50%;
      cursor: pointer; background: rgba(var(--ad-on-surface), 0.08); }
    .btn:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
    .btn[disabled] { opacity: 0.4; pointer-events: none; }
    .btn ha-icon { --mdc-icon-size: 20px; }
    .volume { display: flex; align-items: center; gap: 8px; }
    .volume ha-icon { --mdc-icon-size: 18px; opacity: var(--ad-o2); flex: none; }
    .volume input { flex: 1; min-width: 0; }

    .timers { display: flex; flex-wrap: wrap; gap: 6px; }
    .timer { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: var(--ad-pill, 999px); font-size: var(--ad-fs-s);
      font-weight: 600; font-variant-numeric: tabular-nums; background: rgba(var(--ad-warning), 0.16); color: rgb(var(--ad-warning)); }
    .timer.paused { background: rgba(var(--ad-on-surface), 0.08); color: inherit; }
    .timer.finished { background: rgba(var(--ad-success), 0.18); color: rgb(var(--ad-success)); }
    .timer ha-icon { --mdc-icon-size: 14px; }
  `]

  setConfig(config: SatelliteCardConfig) {
    if (!config?.satellite?.satellite) throw new Error('satellite required')
    super.setConfig(config)
  }

  getCardSize() {
    return 3
  }

  protected watched() {
    const s = this.config!.satellite
    return [s.satellite, ...(s.player ? [s.player] : []), ...(s.timers ? [s.timers] : []), ...(s.mute ? [s.mute] : []), ...s.settings]
  }

  connectedCallback() {
    super.connectedCallback()
    // Timers count down by the second
    this.tick = window.setInterval(() => { if (this.config?.satellite.timers) this.now = Date.now() }, 1000)
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    window.clearInterval(this.tick)
  }

  private get name() {
    return shortName(deviceLabel(this.hass!, this.config!.satellite.device), this.config!.area_name) || deviceLabel(this.hass!, this.config!.satellite.device)
  }

  private clock(ms: number) {
    const s = Math.ceil(ms / 1000)
    const h = Math.floor(s / 3600)
    const m = Math.floor((s % 3600) / 60)
    const pad = (n: number) => String(n).padStart(2, '0')
    return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`
  }

  private renderPlayer(player: HassEntity) {
    const a = player.attributes
    const features = Number(a.supported_features) || 0
    const playing = player.state === 'playing'
    const on = playing || player.state === 'paused'
    const off = player.state === 'unavailable'
    const can = this.canControl(player.entity_id) && !off
    const title = on ? (a.media_title as string | undefined) ?? (a.app_name as string | undefined) : undefined
    const artist = on ? a.media_artist as string | undefined : undefined
    const volume = Math.round(Number(a.volume_level ?? 0) * 100)
    return html`
      <div class="player">
        <div class="np" role="button" tabindex="0" @click=${() => this.moreInfo(player.entity_id)}
          @keydown=${(e: KeyboardEvent) => e.key === 'Enter' && this.moreInfo(player.entity_id)}>
          <span class="t">${title ?? t(this.hass, off ? 'mu.unavailable' : 'mu.idle')}</span>
          ${artist ? html`<span class="a">${artist}</span>` : nothing}
        </div>
        ${features & (F.PAUSE | F.PLAY) ? html`<button class="btn" aria-label=${t(this.hass, playing ? 'mu.pause' : 'mu.play')} ?disabled=${!can || (!on && !playing)}
          @click=${() => this.call('media_player', playing ? 'media_pause' : 'media_play', player.entity_id)}>
          <ha-icon icon=${playing ? 'mdi:pause' : 'mdi:play'}></ha-icon></button>` : nothing}
      </div>
      ${features & F.VOLUME_SET ? html`<div class="volume">
        <ha-icon icon=${volume === 0 ? 'mdi:volume-off' : volume < 50 ? 'mdi:volume-medium' : 'mdi:volume-high'}></ha-icon>
        <input type="range" min="0" max="100" .value=${String(volume)} aria-label=${t(this.hass, 'mu.volume')} ?disabled=${!can}
          @change=${(e: Event) => this.call('media_player', 'volume_set', player.entity_id, { volume_level: Number((e.target as HTMLInputElement).value) / 100 })}>
      </div>` : nothing}`
  }

  private renderTimers() {
    const list = this.hass!.states[this.config!.satellite.timers ?? '']
    if (!list) return nothing
    const timers = voiceTimers(this.hass!, [list], this.now, () => this.requestUpdate())
    if (!timers.length) return nothing
    return html`<div class="timers">${timers.map(timer => {
      const a = timer.attributes
      const left = listTimerLeft({ status: timer.state as 'active', finishes_at: a.finishes_at as string, paused_remaining: a.paused_remaining as number, remaining: a.remaining as number }, this.now)
      const label = timer.state === 'finished' ? t(this.hass, 'sat.timer_done') : this.clock(left)
      return html`<span class="timer ${timer.state}"><ha-icon icon=${timer.state === 'paused' ? 'mdi:timer-pause-outline' : 'mdi:timer-outline'}></ha-icon>${a.friendly_name ? `${a.friendly_name} · ` : ''}${label}</span>`
    })}</div>`
  }

  render() {
    if (!this.config || !this.hass) return nothing
    const s = this.config.satellite
    const sat = this.hass.states[s.satellite]
    const mute = this.hass.states[s.mute ?? '']
    const muted = mute?.state === 'on'
    const state = sat && STATES.includes(sat.state) ? sat.state : sat?.state === 'unavailable' ? 'unavailable' : 'idle'
    const active = state === 'listening' || state === 'responding'
    const status = [t(this.hass, `sat.${state}` as Key), muted ? t(this.hass, 'sat.muted') : ''].filter(Boolean).join(' · ')
    const player = s.player ? this.state(s.player) : undefined
    const count = s.settings.filter(id => !/^(binary_)?sensor\./.test(id)).length
    const open = () => { this.settingsOpen = true }
    const switchMute = mute && mute.entity_id.startsWith('switch.') && this.canControl(mute.entity_id)
    return html`<div class="card ${active ? 'active' : ''} ${muted ? 'muted' : ''}">
      <div class="head" role="button" tabindex="0" aria-haspopup="dialog" aria-label="${this.name}: ${status}"
        @click=${open} @keydown=${(e: KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && open()}>
        <span class="icon"><ha-icon icon=${muted ? 'mdi:microphone-off' : ICON[state] ?? 'mdi:microphone-off'}></ha-icon></span>
        <span class="text"><span class="title">${this.name}</span><span class="status">${status}</span></span>
        ${switchMute ? html`<button class="btn" aria-label=${t(this.hass, muted ? 'sat.unmute' : 'sat.mute')} aria-pressed=${muted}
          @click=${(e: Event) => { e.stopPropagation(); this.call('switch', muted ? 'turn_off' : 'turn_on', mute.entity_id) }}>
          <ha-icon icon=${muted ? 'mdi:microphone-off' : 'mdi:microphone'}></ha-icon></button>` : nothing}
        ${count ? html`<span class="more">${t(this.hass, 'dev.n_settings', { n: count })}<ha-icon icon="mdi:chevron-right"></ha-icon></span>` : nothing}
      </div>
      ${player ? this.renderPlayer(player) : nothing}
      ${this.renderTimers()}
    </div>
    ${s.settings.length ? html`<ad-device .hass=${this.hass} .open=${this.settingsOpen} ?paper=${this.hasAttribute('paper')} ?dark=${this.hasAttribute('dark')}
      .config=${{ type: 'custom:ad-device', device: { device: s.device, area: s.area ?? '', main: s.satellite, entities: s.settings }, area_name: this.config.area_name, window_only: true, status, look: this.config.look, theme: this.config.theme, access: this.config.access }}
      @closed=${() => (this.settingsOpen = false)}></ad-device>` : nothing}`
  }
}
