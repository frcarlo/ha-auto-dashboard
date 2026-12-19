import { css, html, nothing } from 'lit'
import { DetailCard } from './detail-base'
import { t } from '../i18n'
import { isAwning, opensGate } from '../model'
import { deviceClassOf, entityIcon, isUnavailable } from '../presentation'
import { detail } from '../styles/detail'
import { tokens } from '../styles/tokens'

const OPEN = 1, CLOSE = 2, POSITION = 4, STOP = 8, TILT = 128

export class AdCoverDetail extends DetailCard {
  static properties = { ...DetailCard.properties, position: { state: true }, tilt: { state: true } }
  position?: number
  tilt?: number

  static styles = [tokens, detail, css`
    .stage { display: flex; gap: 18px; align-items: center; }
    .frame {
      position: relative; overflow: hidden; width: min(176px, 48vw); aspect-ratio: .94; border-radius: 18px;
      border: 4px solid rgba(var(--tone), .55); box-shadow: 0 0 32px rgba(var(--tone), .15);
      background: linear-gradient(rgba(var(--tone), .18), rgba(var(--tone), .04));
    }
    .fabric {
      position: absolute; inset: 0 0 auto; height: var(--depth); transition: height .2s ease;
      background: repeating-linear-gradient(to bottom, rgba(var(--tone), .76) 0 10px, rgba(var(--tone), .44) 10px 12px);
      box-shadow: 0 3px 0 rgb(var(--tone)), 0 6px 12px rgba(var(--tone), .22);
    }
    .garage { background-size: 100% 32px; background-image: linear-gradient(rgba(var(--tone), .8), rgba(var(--tone), .45) 92%, transparent 92%); }
    .gate, .awning { background: repeating-linear-gradient(90deg, rgba(var(--tone), .85) 0 12px, rgba(var(--tone), .18) 12px 24px); }
    .window { background: rgba(var(--tone), .25); box-shadow: inset 0 0 0 5px rgba(var(--tone), .8); }
    .moving { animation: travel 1.4s ease-in-out infinite alternate; }
    @keyframes travel { to { opacity: .55; } }
    @media (prefers-reduced-motion: reduce) { .moving { animation: none; } .fabric { transition: none; } }
    input { accent-color: rgb(var(--ad-primary)); margin: 0; width: 100%; height: 28px; }
    .vertical { writing-mode: vertical-lr; direction: rtl; height: min(190px, 51vw); width: 32px; }
    .label { display: flex; justify-content: space-between; }
    .state strong { display: flex; align-items: center; gap: 8px; }
  `]

  private run(service: string, data?: Record<string, number>) {
    this.armed = undefined
    this.position = undefined
    this.call('cover', service, this.config!.entity, data)
  }

  private setPosition(value: number) {
    const entity = this.entity!
    if (opensGate(entity) && value > (entity.attributes.current_position ?? 0)) {
      this.position = undefined
      this.confirm('position:' + value, () => this.run('set_cover_position', { position: value }))
    } else this.run('set_cover_position', { position: value })
  }

  protected render() {
    const entity = this.entity
    const hass = this.hass
    if (!entity || !hass) return nothing
    const a = entity.attributes
    const features = Number(a.supported_features)
    const awning = isAwning(entity)
    const open = entity.state === 'open' || entity.state === 'opening'
    const moving = entity.state === 'opening' || entity.state === 'closing'
    const pending = this.armed?.startsWith('position:') ? Number(this.armed.slice(9)) : undefined
    const position = this.position ?? pending ?? a.current_position
    const level = position ?? (moving ? 50 : open ? 100 : 0)
    const tilt = this.tilt ?? a.current_tilt_position
    const kind = awning ? 'awning' : deviceClassOf(entity)
    const buttons = this.deviceButtonActions()
    return html`<div class="wrap" style="--tone:var(${isUnavailable(entity) ? '--ad-on-surface' : '--ad-primary'})">
      <div class="stage">
        <div class="frame ${moving ? 'moving' : ''}" aria-hidden="true">
          <div class="fabric ${kind}" style="--depth:${awning ? level : 100 - level}%"></div>
        </div>
        ${features & POSITION ? html`<input class="vertical" type="range" min="0" max="100" .value=${String(level)}
          aria-label=${t(hass, 'cv.position')} aria-orientation="vertical" ?disabled=${!this.controllable}
          @input=${(e: Event) => { this.armed = undefined; this.position = (e.target as HTMLInputElement).valueAsNumber }}
          @change=${(e: Event) => this.setPosition((e.target as HTMLInputElement).valueAsNumber)}>` : nothing}
      </div>
      <div class="state">
        <strong class=${this.armed ? 'armed' : 'tone'}><ha-icon icon=${entityIcon(entity, open)}></ha-icon>
          ${this.armed ? t(hass, 'gate.again') : this.stateText(entity)}${position != null && !isUnavailable(entity) ? ` · ${position} %` : nothing}</strong>
        <span class="facts">${this.batteryFact(entity)}${entity.last_changed ? this.ago(entity.last_changed) : nothing}</span>
      </div>
      ${features & (OPEN | STOP | CLOSE) || buttons.length || pending !== undefined ? html`<div class="actions">
        ${pending !== undefined ? this.action('mdi:check', t(hass, 'cv.apply'), () => this.setPosition(level), { armed: true }) : nothing}
        ${features & OPEN ? this.action(awning ? 'mdi:arrow-expand-horizontal' : 'mdi:arrow-up', t(hass, awning ? 'extend' : 'dev.open'),
          () => opensGate(entity) ? this.confirm('open', () => this.run('open_cover')) : this.run('open_cover'), { armed: this.armed === 'open' }) : nothing}
        ${features & STOP ? this.action('mdi:stop', t(hass, 'vd.stop'), () => this.run('stop_cover')) : nothing}
        ${features & CLOSE ? this.action(awning ? 'mdi:arrow-collapse-horizontal' : 'mdi:arrow-down', t(hass, awning ? 'retract' : 'dev.close'),
          () => this.run('close_cover')) : nothing}
        ${buttons}
      </div>` : nothing}
      ${features & TILT ? html`<label class="section"><span class="label">${t(hass, 'cv.tilt')}<span>${tilt == null ? '–' : tilt + ' %'}</span></span>
        <input type="range" min="0" max="100" .value=${String(tilt ?? 0)} ?disabled=${!this.controllable}
          @input=${(e: Event) => { this.tilt = (e.target as HTMLInputElement).valueAsNumber }}
          @change=${(e: Event) => {
            this.run('set_cover_tilt_position', { tilt_position: (e.target as HTMLInputElement).valueAsNumber })
            this.tilt = undefined
          }}></label>` : nothing}
      ${this.renderChoices()}${this.renderReadings()}
    </div>`
  }
}
