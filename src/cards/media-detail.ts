import { css, html, nothing } from 'lit'
import { DetailCard } from './detail-base'
import { t } from '../i18n'
import { detail, detailFields } from '../styles/detail'
import { tokens } from '../styles/tokens'

const PAUSE = 1, VOLUME = 4, MUTE = 8, PREVIOUS = 16, NEXT = 32, ON = 128, OFF = 256, SOURCE = 2048, PLAY = 16384

export class AdMediaDetail extends DetailCard {
  static styles = [tokens, detail, detailFields, css`
    img { width: min(220px, 60vw); aspect-ratio: 1; object-fit: cover; border-radius: 20px; }
    .actions { gap: 12px; }
    .field span { display: flex; justify-content: space-between; }
  `]

  protected render() {
    const entity = this.state(this.config!.entity)
    if (!entity) return nothing
    const { attributes: a, entity_id: id, state } = entity
    const features = Number(a.supported_features)
    const playing = state === 'playing'
    const off = state === 'off'
    const art = a.entity_picture_local || a.entity_picture
    const send = (service: string, data?: Record<string, unknown>) => this.call('media_player', service, id, data)
    const volume = Math.round((a.volume_level ?? 0) * 100)
    const sources: string[] = a.source_list ?? []
    return html`<div class="wrap">
      ${art ? html`<img src=${art} alt="">` : html`<div class="disc"><ha-icon icon="mdi:speaker"></ha-icon></div>`}
      <div class="state"><strong>${a.media_title || this.stateText(entity)}</strong>
        <span class="facts">${a.media_artist}</span></div>
      <div class="actions">
        ${features & PREVIOUS ? this.action('mdi:skip-previous', t(this.hass, 'mu.previous'), () => send('media_previous_track')) : nothing}
        ${features & (playing ? PAUSE : PLAY) ? this.action(playing ? 'mdi:pause' : 'mdi:play', t(this.hass, playing ? 'mu.pause' : 'mu.play'),
          () => send(playing ? 'media_pause' : 'media_play'), { pressed: playing }) : nothing}
        ${features & NEXT ? this.action('mdi:skip-next', t(this.hass, 'mu.next'), () => send('media_next_track')) : nothing}
        ${features & MUTE ? this.action('mdi:volume-off', t(this.hass, 'mu.mute'),
          () => send('volume_mute', { is_volume_muted: !a.is_volume_muted }), { pressed: !!a.is_volume_muted }) : nothing}
        ${features & (off ? ON : OFF) ? this.action('mdi:power', t(this.hass, off ? 'on' : 'off'), () => send(off ? 'turn_on' : 'turn_off')) : nothing}
      </div>
      ${features & VOLUME ? html`<label class="field"><span>${t(this.hass, 'mu.volume')}<output .value=${volume + ' %'}></output></span>
        <input type="range" .value=${String(volume)} ?disabled=${!this.controllable}
          @input=${(e: Event) => { this.renderRoot.querySelector('output')!.value = (e.target as HTMLInputElement).value + ' %' }}
          @change=${(e: Event) => send('volume_set', { volume_level: (e.target as HTMLInputElement).valueAsNumber / 100 })}></label>` : nothing}
      ${features & SOURCE && sources.length ? html`<label class="field">${t(this.hass, 'dt.source')}
        <select ?disabled=${!this.controllable} @change=${(e: Event) => send('select_source', { source: (e.target as HTMLSelectElement).value })}>
          ${sources.map(source => html`<option .selected=${source === a.source}>${source}</option>`)}
        </select></label>` : nothing}
    </div>`
  }
}
