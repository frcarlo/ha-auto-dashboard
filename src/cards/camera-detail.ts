// A camera up close, in the dashboard's window in place of HA's dialog: the live picture large with "Live" and the
// time on it, what the camera sees right now as chips over the picture, round glass buttons at its side (full
// screen, the lights at the camera, HA's dialog for recordings and settings), and beneath what it noticed today.
// After the doorbell view in Phenomenon Studio's "Sentry" shot on Dribbble.
import { css, html, nothing } from 'lit'
import { BaseCard, type BaseConfig } from './base'
import { t, type Key } from '../i18n'
import { DETECTION_ICON, detectionsFrom, type CameraInfo, type Detection } from '../cameras'
import { entityName } from '../presentation'
import { relativeTime } from '../system'
import { tokens } from '../styles/tokens'

interface CameraDetailConfig extends BaseConfig {
  entity: string
  /** What the dashboard knows of the camera: its detection sensors and lights */
  camera?: CameraInfo
}

type CardHelpers = { createCardElement(config: object): HTMLElement & { hass?: unknown } }
let helpers: Promise<CardHelpers> | undefined
const loadHelpers = () => {
  const load = (window as unknown as { loadCardHelpers?: () => Promise<CardHelpers> }).loadCardHelpers
  return load ? (helpers ??= load()) : undefined
}

/** Without HA's player, a new still this often */
const STILL_EVERY = 5_000
const HISTORY_EVERY = 60_000
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime() }

export class AdCameraDetail extends BaseCard<CameraDetailConfig> {
  static properties = { ...BaseCard.properties, still: { state: true }, detections: { state: true }, now: { state: true } }

  still?: string
  detections: Detection[] = []
  now = Date.now()
  private live?: HTMLElement & { hass?: unknown }
  private liveFor?: string
  private timer?: number
  private historyAt = 0
  private stillAt = 0

  protected watched() {
    const c = this.config!.camera
    return [this.config!.entity, ...(c?.detections ?? []).map(d => d.entity), ...(c?.lights ?? [])]
  }

  connectedCallback() {
    super.connectedCallback()
    this.timer = window.setInterval(() => this.tick(), 1000)
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    window.clearInterval(this.timer)
    this.live = undefined
    this.liveFor = undefined
  }

  private tick() {
    this.now = Date.now()
    if (document.visibilityState === 'hidden') return
    if (!this.live && this.now - this.stillAt >= STILL_EVERY) this.fetchStill()
    if (this.now - this.historyAt > HISTORY_EVERY) void this.loadHistory()
  }

  protected updated(changed: Map<string, unknown>) {
    if (!this.hass || !this.config) return
    if (this.live) this.live.hass = this.hass
    if (!this.still) this.fetchStill()
    if (!this.historyAt) void this.loadHistory()
    // A sensor just saw something: read the day again once HA has written it down
    const old = changed.get('hass') as typeof this.hass
    const fresh = (this.config.camera?.detections ?? []).some(d => old && old.states[d.entity] !== this.hass!.states[d.entity])
    if (fresh) window.setTimeout(() => void this.loadHistory(), 2000)
  }

  /** A still from HA's camera proxy, loaded aside so the old one stays until the new one is there */
  private fetchStill() {
    const src = this.hass?.states[this.config!.entity]?.attributes.entity_picture as string | undefined
    if (!src) return
    this.stillAt = Date.now()
    const url = src.startsWith('data:') ? src : `${src}${src.includes('?') ? '&' : '?'}_=${Date.now()}`
    const img = new Image()
    img.onload = () => { this.still = url }
    img.src = url
  }

  private async loadHistory() {
    const hass = this.hass
    const camera = this.config?.camera
    this.historyAt = Date.now()
    const ids = (camera?.detections ?? []).map(d => d.entity)
    if (!hass?.callWS || !camera || !ids.length) return
    const since = startOfToday()
    try {
      const history = await hass.callWS<Record<string, { s: string; lu?: number; lc?: number }[]>>({
        type: 'history/history_during_period', start_time: new Date(since).toISOString(), entity_ids: ids,
        minimal_response: true, no_attributes: true, significant_changes_only: false,
      })
      this.detections = detectionsFrom(history ?? {}, [camera], since)
    } catch {
      // Without the history the window shows the picture only
    }
  }

  /** HA's own camera card plays the stream (WebRTC or HLS, whatever the camera offers) */
  private liveCard() {
    const entity = this.config!.entity
    if (this.liveFor === entity && this.live) return this.live
    const load = loadHelpers()
    if (!load || this.liveFor === entity) return undefined
    this.liveFor = entity
    void load.then(h => {
      if (this.liveFor !== entity) return
      const el = h.createCardElement({ type: 'picture-entity', entity, camera_view: 'live', show_name: false, show_state: false, tap_action: { action: 'none' }, hold_action: { action: 'none' } })
      el.hass = this.hass
      this.live = el
      this.requestUpdate()
    })
    return undefined
  }

  private fullscreen() {
    const stage = this.renderRoot.querySelector<HTMLElement>('.stage')
    if (!stage) return
    if (document.fullscreenElement) void document.exitFullscreen()
    else void stage.requestFullscreen?.().catch(() => undefined)
  }

  private time(ms: number, seconds = false) {
    return new Date(ms).toLocaleTimeString(this.hass?.locale?.language ?? this.hass?.language, { hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}) })
  }

  private kindText(d: Pick<Detection, 'kind' | 'name'>) {
    return d.name ? t(this.hass, 'cam.face', { name: d.name }) : t(this.hass, `cam.${d.kind}` as Key)
  }

  static styles = [tokens, css`
    :host { display: block; }
    .wrap { display: flex; flex-direction: column; gap: 16px; }

    .stage { position: relative; aspect-ratio: 16 / 9; border-radius: 22px; overflow: hidden; background: #0b0d0d; isolation: isolate; }
    .stage:fullscreen { border-radius: 0; aspect-ratio: auto; }
    .stage img, .player { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
    .player { --ha-card-border-radius: 0; --ha-card-border-width: 0; }
    .none { position: absolute; inset: 0; display: grid; place-items: center; color: rgba(255, 255, 255, 0.4); }
    .none ha-icon { --mdc-icon-size: 48px; }

    /* Glass on the picture: dark, blurred, a hairline */
    .glass {
      background: rgba(10, 12, 12, 0.45); color: #fff; backdrop-filter: blur(14px) saturate(140%); -webkit-backdrop-filter: blur(14px) saturate(140%);
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.14);
    }
    .badge {
      position: absolute; left: 50%; top: 12px; transform: translateX(-50%); display: inline-flex; align-items: center; gap: 8px;
      padding: 6px 12px; border-radius: 999px; font-size: var(--ad-fs-s); font-variant-numeric: tabular-nums; white-space: nowrap;
    }
    .rec { width: 8px; height: 8px; border-radius: 50%; background: #ef4444; box-shadow: 0 0 8px #ef4444; animation: ad-rec 1.6s ease-in-out infinite; }
    @keyframes ad-rec { 50% { opacity: 0.35; } }
    @media (prefers-reduced-motion: reduce) { .rec { animation: none; } }

    .side { position: absolute; right: 12px; top: 50%; transform: translateY(-50%); display: flex; flex-direction: column; gap: 10px; }
    .side button {
      all: unset; box-sizing: border-box; width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; cursor: pointer;
    }
    .side button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
    .side button.on { background: rgba(var(--ad-warning), 0.9); color: #2a1503; box-shadow: 0 0 16px rgba(var(--ad-warning), 0.6); }
    .side button[disabled] { opacity: 0.4; cursor: default; }
    .side ha-icon { --mdc-icon-size: 22px; }

    /* What it sees now, over the bottom of the picture */
    .seen { position: absolute; left: 12px; bottom: 12px; right: 68px; display: flex; flex-wrap: wrap; gap: 8px; }
    .seen span { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px 6px 8px; border-radius: 999px; font-size: var(--ad-fs-s); }
    .seen ha-icon { --mdc-icon-size: 18px; color: #fbbf24; }

    .label { font-size: var(--ad-fs-s); opacity: var(--ad-o2); margin-bottom: 8px; }
    .rows { display: flex; flex-direction: column; border-radius: 18px; overflow: hidden; background: rgba(var(--ad-on-surface), 0.04); }
    .row { display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 8px 14px; }
    .row + .row { border-top: 1px solid rgba(var(--ad-on-surface), 0.06); }
    .row .ic { width: 32px; height: 32px; flex: none; border-radius: 10px; display: grid; place-items: center; background: rgba(var(--ad-on-surface), 0.07); }
    .row .ic ha-icon { --mdc-icon-size: 18px; }
    .row .what { flex: 1; min-width: 0; font-size: var(--ad-fs-s); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .row .at { font-size: var(--ad-fs-s); font-variant-numeric: tabular-nums; opacity: var(--ad-o2); white-space: nowrap; }
    .empty { font-size: var(--ad-fs-s); opacity: var(--ad-o3); padding: 4px 2px; }
  `]

  protected render() {
    const hass = this.hass
    const entity = hass?.states[this.config!.entity]
    if (!hass || !entity) return nothing
    const camera = this.config!.camera
    const live = this.liveCard()
    const still = this.still ?? (entity.attributes.entity_picture as string | undefined)
    // What the sensors say right now; a face helper names someone instead of being on
    const seen = (camera?.detections ?? []).flatMap((d): Pick<Detection, 'kind' | 'name'>[] => {
      const s = hass.states[d.entity]
      if (!s) return []
      if (d.kind === 'face') return /^(|unknown|unavailable)$/.test(s.state.trim()) ? [] : [{ kind: d.kind, name: s.state }]
      return s.state === 'on' && d.kind !== 'visitor' ? [{ kind: d.kind }] : []
    })
    const lights = (camera?.lights ?? []).slice(0, 2).map(id => hass.states[id]).filter(Boolean)
    return html`<div class="wrap">
      <div class="stage">
        ${still ? html`<img src=${still} alt=${entityName(entity)}>` : html`<div class="none"><ha-icon icon="mdi:cctv"></ha-icon></div>`}
        ${live ? html`<div class="player">${live}</div>` : nothing}
        <span class="badge glass"><span class="rec"></span>${t(hass, 'cam.live')} · ${this.time(this.now, true)}</span>
        <div class="side">
          <button class="glass" aria-label=${t(hass, 'cd.fullscreen')} title=${t(hass, 'cd.fullscreen')} @click=${() => this.fullscreen()}>
            <ha-icon icon="mdi:fullscreen"></ha-icon></button>
          ${lights.map(l => html`<button class="glass ${l!.state === 'on' ? 'on' : ''}" aria-pressed=${l!.state === 'on'}
            aria-label=${entityName(l)} title=${entityName(l)} ?disabled=${!this.canControl(l!.entity_id)} @click=${() => this.toggle(l!)}>
            <ha-icon icon=${l!.state === 'on' ? 'mdi:lightbulb-on' : 'mdi:lightbulb-outline'}></ha-icon></button>`)}
          <button class="glass" aria-label=${t(hass, 'cam.more_sub')} title=${t(hass, 'cam.more_sub')} @click=${() => this.moreInfo(entity.entity_id, true)}>
            <ha-icon icon="mdi:filmstrip-box-multiple"></ha-icon></button>
        </div>
        ${seen.length ? html`<div class="seen">${seen.map(s => html`<span class="glass"><ha-icon icon=${DETECTION_ICON[s.kind]}></ha-icon>${this.kindText(s)}</span>`)}</div>` : nothing}
      </div>
      ${camera?.detections?.length ? html`<div>
        <div class="label">${t(hass, 'cam.today')}</div>
        ${this.detections.length ? html`<div class="rows">${this.detections.slice(0, 8).map(d => html`<div class="row">
          <span class="ic"><ha-icon icon=${DETECTION_ICON[d.kind]}></ha-icon></span>
          <span class="what">${this.kindText(d)}</span>
          <span class="at">${this.time(d.at)} · ${relativeTime(d.at, hass.locale?.language ?? hass.language, this.now)}</span>
        </div>`)}</div>` : html`<div class="empty">${t(hass, 'cam.none_today')}</div>`}
      </div>` : nothing}
    </div>`
  }
}
