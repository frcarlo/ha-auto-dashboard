import { css, html } from 'lit'
import { t } from '../i18n'
import { isDark, styleAccent } from '../styles/accents'
import { isHexColor, lookBackground } from '../styles/palette'
import { tokens } from '../styles/tokens'
import type { HomeAssistant, Look } from '../types'
import { BaseCard } from './base'

const SWATCHES = [undefined, '#0ea5e9', '#14b8a6', '#22c55e', '#f59e0b', '#f43f5e', '#a855f7', '#64748b']

export function accentPicker(hass: HomeAssistant, config: Look, set: (value?: string) => void) {
  const fallback = styleAccent(config.look, isDark(config.theme, hass.themes?.darkMode))
  const current = isHexColor(config.primary_color) ? config.primary_color.toLowerCase() : undefined
  const buttons = SWATCHES.map(color => {
    const label = color ?? t(hass, 'ed.like_style')
    return html`<button class="swatch" style="background:${color ?? fallback}" aria-label=${label} title=${label}
      aria-pressed=${current === color} @click=${() => set(color)}></button>`
  })
  return { buttons, current, fallback }
}

// Use the same theme attributes, fonts and inline palette as the dashboard, even for an unsaved draft.
export class AdLookPreview extends BaseCard {
  static styles = [tokens, css`
    :host { display: block; pointer-events: none; user-select: none; }
    .page { display: flex; justify-content: center; gap: 10px; padding: 18px 12px; border-radius: 14px; overflow: hidden; }
    .card { display: flex; flex-direction: column; justify-content: space-between; height: 94px; padding: 15px; transition: none; }
    .room { flex: 1 1 190px; max-width: 220px; }
    .heading, .chip { display: flex; align-items: center; gap: 6px; }
    .heading { justify-content: space-between; font-size: 16px; font-weight: 600; }
    .toggle { display: flex; justify-content: flex-end; width: 32px; border-radius: 20px; padding: 3px; background: rgb(var(--ad-primary)); }
    .toggle::after { content: ''; width: 15px; height: 15px; border-radius: 50%; background: rgb(var(--ad-on-primary)); }
    .chip { align-self: flex-start; background: rgba(var(--ad-primary), .16); border-radius: var(--ad-pill); padding: 5px 10px; font-size: 13px; }
    .chip ha-icon { color: rgb(var(--ad-primary)); --mdc-icon-size: 16px; }
    .light { flex: 0 1 100px; font-weight: 600; }
    .bulb {
      display: grid; place-items: center; width: 32px; height: 32px; border-radius: var(--ad-pill);
      color: #271500; background: rgb(var(--ad-warning)); --mdc-icon-size: 20px;
    }
  `]

  protected render() {
    const theme = this.hasAttribute('dark') ? 'dark' : 'light'
    const background = lookBackground({ ...this.config, theme }) ?? 'var(--ad-bg)'
    return html`<div class="page" style="background:${background}">
      <div class="card room">
        <div class="heading">${t(this.hass!, 'home')}<span class="toggle"></span></div>
        <span class="chip"><ha-icon icon="mdi:thermometer"></ha-icon>21 °C</span>
      </div>
      <div class="card light on"><span class="bulb"><ha-icon icon="mdi:lightbulb"></ha-icon></span>${t(this.hass!, 'lights')}</div>
    </div>`
  }
}
