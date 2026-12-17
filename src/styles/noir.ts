// The "noir" look: near black with a warm glow like a lamp in a dark room, one mint accent for what is switched,
// amber for light, large soft corners and the Outfit typeface. After Nixtio's "Smart House" shot on Dribbble.
// Outfit: SIL Open Font License 1.1, see assets/fonts/OFL-Outfit.txt.
import { css } from 'lit'
import outfit from '../../assets/fonts/outfit-latin.woff2?inline'

/** Colors of the page behind the cards, dark and light: the warm glow sits top left like in the cards */
export const NOIR_BG = {
  dark: { base: '#040606', glow: 'rgba(165, 66, 24, 0.30)', cool: 'rgba(40, 136, 154, 0.10)' },
  light: { base: '#eeece9', glow: 'rgba(165, 66, 24, 0.10)', cool: 'rgba(40, 136, 154, 0.06)' },
}

const FONT_ID = 'ad-noir-font'

/** Like the paper font: into the document once, only when a card in this look appears. */
export function useNoirFont() {
  if (typeof document === 'undefined' || document.getElementById(FONT_ID)) return
  const style = document.createElement('style')
  style.id = FONT_ID
  style.textContent = `@font-face{font-family:"Outfit";font-style:normal;font-weight:100 900;font-display:swap;`
    + `src:url(${outfit}) format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,`
    + `U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}`
  document.head.append(style)
}

export const noir = css`
  :host([noir]) {
    --ad-bg: #eeece9;
    --ad-surface: #f8f7f5;
    --ad-surface-variant: #e4e1dc;
    --ad-on-surface: 4, 6, 6;
    --ad-primary: 5, 101, 76;
    --ad-on-primary: 255, 255, 255;
    --ad-warning: 196, 84, 30;
    --ad-info: 40, 136, 154;
    --ad-success: 5, 101, 76;
    --ad-error: 200, 40, 40;
    --ad-radius: 28px;
    --ad-pill: 999px;
    --ad-glow: rgba(165, 66, 24, 0.07);
    --ad-edge: rgba(4, 6, 6, 0.06);
    --ad-shadow: 0 12px 32px rgba(36, 51, 61, 0.08);
    --ad-glass-bg: rgba(248, 247, 245, 0.6);
    --ad-glass-hi: rgba(255, 255, 255, 0.8);
    font-family: 'Outfit', var(--ha-font-family-body, Roboto, system-ui, sans-serif);
    -webkit-font-smoothing: antialiased;
  }
  :host([noir][dark]) {
    --ad-bg: #040606;
    --ad-surface: #121414;
    --ad-surface-variant: #1d2020;
    --ad-on-surface: 238, 236, 233;
    --ad-primary: 52, 232, 200;
    --ad-on-primary: 4, 6, 6;
    --ad-warning: 255, 148, 38;
    --ad-info: 64, 178, 200;
    --ad-success: 52, 232, 200;
    --ad-error: 255, 84, 96;
    --ad-glow: rgba(165, 66, 24, 0.22);
    --ad-edge: rgba(255, 255, 255, 0.06);
    --ad-shadow: 0 18px 40px rgba(0, 0, 0, 0.45);
    --ad-glass-bg: rgba(18, 20, 20, 0.55);
    --ad-glass-hi: rgba(255, 255, 255, 0.07);
  }

  /* A dark card with the warm glow of a lamp in its top left corner, a hairline and a faint light along the top */
  :host([noir]) .card {
    background: radial-gradient(ellipse 90% 70% at 0% 0%, var(--ad-glow), transparent 72%), var(--ad-surface);
    box-shadow: var(--ad-shadow), inset 0 0 0 1px var(--ad-edge), inset 0 1px 0 var(--ad-glass-hi);
  }
  :host([noir][glass]) .card {
    background: radial-gradient(ellipse 90% 70% at 0% 0%, var(--ad-glow), transparent 72%), var(--ad-glass-bg);
  }
  /* What is switched on gets a mint hairline */
  :host([noir]) .card.on { box-shadow: var(--ad-shadow), inset 0 0 0 1px rgba(var(--ad-primary), 0.35), inset 0 1px 0 var(--ad-glass-hi); }
  /* A room with light on: the glow grows and turns amber */
  :host([noir]) .card.lit:not(.photo) {
    background: radial-gradient(ellipse 110% 90% at 0% 0%, rgba(var(--ad-warning), 0.26), transparent 72%), var(--ad-surface);
    filter: none;
  }
  :host([noir]) .card.lit::before { display: none; }

  /* Round status buttons become soft squares like the room icons in the shot; on, they fill mint */
  :host([noir]) .dot { border-radius: 10px; }
  :host([noir]) .dot:not(.primary, .warning, .info, .error, .success) { box-shadow: inset 0 0 0 1px var(--ad-edge); }
  :host([noir]) .dot:is(.primary, .success) { box-shadow: 0 0 14px rgba(var(--ad-primary), 0.35); }
  /* Mint is light: what sits on it is dark */
  :host([noir][dark]) .dot.success { color: rgb(var(--ad-on-primary)); }

  /* Large values in Outfit: light, not hairline */
  :host([noir]) .big { font-weight: 300; letter-spacing: -0.03em; }
  :host([noir]) .name { font-weight: 400; }

  /*
   * Light: no fill rising from the bottom but a row of dots along it, amber as far as the light is bright,
   * grey after; the lamp button glows amber.
   */
  :host([noir]) .light .rise {
    inset: auto 14px 12px 14px; height: 6px;
    background: linear-gradient(to right, rgb(var(--ad-warning)) var(--level, 0%), rgba(var(--ad-on-surface), 0.16) var(--level, 0%));
    -webkit-mask: radial-gradient(circle at 3px 3px, #000 2.6px, transparent 3px) 0 0 / 8.5px 6px repeat-x;
    mask: radial-gradient(circle at 3px 3px, #000 2.6px, transparent 3px) 0 0 / 8.5px 6px repeat-x;
    transition: none;
  }
  :host([noir]) .light .rise::after { display: none; }
  /* Room for the dots below the name and state */
  :host([noir]) .light { padding-bottom: 26px; }
  :host([noir]) .card.light.on {
    background: radial-gradient(ellipse 100% 80% at 0% 0%, rgba(var(--ad-warning), 0.2), transparent 72%), var(--ad-surface);
    box-shadow: var(--ad-shadow), inset 0 0 0 1px rgba(var(--ad-warning), 0.28), inset 0 1px 0 var(--ad-glass-hi);
  }
  :host([noir]) .light .bulb { border-radius: 14px; }
  :host([noir]) .light.on .bulb { color: #2a1503; box-shadow: 0 6px 22px rgba(var(--ad-warning), 0.5); }
  :host([noir]) .light.busy .bulb::after { border-radius: 17px; }

  /* Room pictures stay closer to their own colors, like the camera stills in the shot */
  :host([noir]) .photo .pic { filter: saturate(0.6) brightness(0.62); }
  :host([noir]) .photo.night .pic { filter: saturate(0.5) brightness(0.45); }
  :host([noir]) .card.photo { background: #0b0d0d; }
`
