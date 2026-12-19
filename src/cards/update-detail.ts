import { css, html, nothing } from 'lit'
import { DetailCard } from './detail-base'
import { t } from '../i18n'
import { detail, detailFields } from '../styles/detail'
import { tokens } from '../styles/tokens'

export class AdUpdateDetail extends DetailCard {
  static styles = [tokens, detail, detailFields, css`
    .disc { width: 136px; }
    .versions { display: flex; align-items: center; gap: 18px; text-align: center; }
    .note { white-space: pre-wrap; }
  `]

  protected render() {
    const entity = this.entity
    if (!entity) return nothing
    const { attributes: a, entity_id: id } = entity
    const busy = a.in_progress === true || typeof a.in_progress === 'number'
    const percent = a.update_percentage ?? a.in_progress
    const url = String(a.release_url ?? '')
    return html`<div class="wrap">
      <div class="disc ${busy ? 'busy' : ''}"><ha-icon icon="mdi:package-up"></ha-icon></div>
      <div class="state"><strong>${a.title ?? this.stateText(entity)}</strong></div>
      <div class="versions">
        <div><div class="label">${t(this.hass, 'dt.installed')}</div>${a.installed_version ?? '–'}</div>
        <ha-icon icon="mdi:arrow-right"></ha-icon>
        <div><div class="label">${t(this.hass, 'dt.latest')}</div>${a.latest_version ?? '–'}</div>
      </div>
      ${a.release_summary ? html`<div class="note">${a.release_summary}</div>` : nothing}
      ${/^https?:\/\//i.test(url) ? html`<a class="link" href=${url} target="_blank" rel="noopener noreferrer">${t(this.hass, 'dt.release')} ↗</a>` : nothing}
      ${busy ? html`<label class="field">${t(this.hass, 'dt.progress')} ${typeof percent === 'number' ? percent + ' %' : ''}
        <progress max="100" value=${typeof percent === 'number' ? percent : nothing}></progress></label>`
        : entity.state === 'on' ? html`<div class="actions">
          ${Number(a.supported_features) & 1 ? this.action('mdi:download', t(this.hass, 'dt.install'), () => this.call('update', 'install', id)) : nothing}
          ${!a.auto_update ? this.action('mdi:skip-next', t(this.hass, 'dt.skip'), () => this.call('update', 'skip', id)) : nothing}
        </div>` : nothing}
    </div>`
  }
}
