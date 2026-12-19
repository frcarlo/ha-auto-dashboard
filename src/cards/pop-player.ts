// The player in the window popped out of the browser (see pop-out.ts): the speaker's big player, as in the window
// on the dashboard, on a surface of its own since the window has no page beneath it.
import { css, html } from 'lit'
import { BaseCard, type BaseConfig } from './base'
import { tokens } from '../styles/tokens'
import type { MusicPlayer } from '../music'

export interface PopPlayerConfig extends BaseConfig {
  players: MusicPlayer[]
  solo: string
}

type Player = HTMLElement & { hass?: unknown; setConfig?: (config: object) => void }

export class AdPopPlayer extends BaseCard<PopPlayerConfig> {
  private player?: Player

  setConfig(config: PopPlayerConfig) {
    super.setConfig(config)
    const { players, solo, theme, look, primary_color, access } = config
    this.player ??= document.createElement('ad-music') as Player
    // No glass: nothing shines through a window of its own
    this.player.setConfig?.({ type: 'custom:ad-music', players, solo, theme, look, primary_color, access })
  }

  protected shouldUpdate(changed: Map<string | number | symbol, unknown>) {
    if (this.player && changed.has('hass')) this.player.hass = this.hass
    return super.shouldUpdate(changed as never)
  }

  static styles = [tokens, css`
    :host { display: block; height: 100%; overflow-y: auto; box-sizing: border-box; padding: 12px; background: var(--ad-surface); scrollbar-width: thin; }
  `]

  protected render() {
    return html`${this.player}`
  }
}
