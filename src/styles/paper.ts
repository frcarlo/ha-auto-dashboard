// The "paper" look: graphite on white or near black, one signal orange for what is on, flat cards with a
// hairline edge, and the Archivo typeface. Colors after Grafit Cards (github.com/dnlbbrg/grafit-cards, MIT).
// Archivo: SIL Open Font License 1.1, see assets/fonts/OFL.txt.
import { css, unsafeCSS } from 'lit'
import { accents } from './accents'
import archivo from '../../assets/fonts/archivo-latin.woff2?inline'

/** Page behind the cards, dark and light */
export const PAPER_BG = { dark: '#121211', light: '#f2f2f1' }

const FONT_ID = 'ad-paper-font'

/**
 * A font face in a shadow root is ignored by Chrome, so it goes into the document once, and only when a
 * card in the paper look appears: the HArmony look never loads it.
 */
export function usePaperFont() {
  if (typeof document === 'undefined' || document.getElementById(FONT_ID)) return
  const style = document.createElement('style')
  style.id = FONT_ID
  style.textContent = `@font-face{font-family:"Archivo";font-style:normal;font-weight:100 900;font-stretch:75% 125%;font-display:swap;`
    + `src:url(${archivo}) format("woff2");unicode-range:U+0020-007E,U+00A0-00FF,U+0131,U+0152-0153,U+02C6,U+02DC,U+2013-2014,`
    + `U+2018-201A,U+201C-201E,U+2022,U+2026,U+2039-203A,U+20AC,U+2122,U+2191,U+2193,U+2212}`
  document.head.append(style)
}

export const paper = css`
  :host([paper]) {
    --ad-bg: #f2f2f1;
    --ad-surface: #ffffff;
    --ad-surface-variant: #f2f2f1;
    --ad-on-surface: 20, 20, 20;
    --ad-primary: ${unsafeCSS(accents.paper.light)};
    --ad-on-primary: 255, 255, 255;
    --ad-warning: 229, 83, 26;
    --ad-info: 31, 111, 154;
    --ad-success: 29, 138, 86;
    --ad-error: 196, 38, 29;
    --ad-radius: 12px;
    --ad-pill: 8px;
    --ad-shadow: none;
    --ad-edge: rgba(20, 20, 20, 0.16);
    font-family: 'Archivo', var(--ha-font-family-body, Roboto, system-ui, sans-serif);
    -webkit-font-smoothing: antialiased;
  }
  :host([paper][dark]) {
    --ad-bg: #121211;
    --ad-surface: #1a1a19;
    --ad-surface-variant: #1e1e1d;
    --ad-on-surface: 232, 229, 224;
    --ad-primary: ${unsafeCSS(accents.paper.dark)};
    --ad-on-primary: 18, 18, 17;
    --ad-warning: 240, 112, 58;
    --ad-info: 93, 176, 220;
    --ad-success: 79, 191, 134;
    --ad-error: 240, 103, 95;
    --ad-edge: #3a3a38;
  }

  /* Flat: no shadow, a hairline drawn inside so it takes no room from the content */
  :host([paper]) .card { box-shadow: inset 0 0 0 1px var(--ad-edge); }
  /* What is on gets the signal color as its frame, not a fill */
  :host([paper]) .card:is(.on, .lit) { box-shadow: inset 0 0 0 1.5px rgb(var(--ad-warning)); }
  /* A room with light on: the same frame, no warm wash and no lift */
  :host([paper]) .card.lit { background: var(--ad-surface); filter: none; }
  :host([paper]) .card.lit::before { display: none; }

  /* Light: the frame and a quiet tint up to the brightness instead of an amber glow */
  :host([paper]) .light .rise { background: rgba(var(--ad-warning), 0.08); }
  :host([paper]) .light .rise::after { height: 1px; }
  :host([paper]) .light .bulb { background: transparent; }
  :host([paper]) .light.on .bulb { background: transparent; box-shadow: none; color: rgb(var(--ad-warning)); }

  /* Round buttons become small squares; their fills stay, so a filled play button keeps its icon visible */
  :host([paper]) :is(.dot, .btn, .close, .icon-btn, .gear, .play, .ctrl, .more, .avatar, .person, .swatch) { border-radius: 8px; }
  /* The lamp button and the ring that turns around it while HA switches */
  :host([paper]) .light .bulb { border-radius: 8px; }
  :host([paper]) .light.busy .bulb::after { border-radius: 11px; }
`
