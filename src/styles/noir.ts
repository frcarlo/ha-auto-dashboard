// The "noir" look: near black with a warm glow like a lamp in a dark room, one mint accent for what is switched,
// amber for light, large soft corners and the Outfit typeface. After Nixtio's "Smart House" shot on Dribbble.
// Outfit: SIL Open Font License 1.1, see assets/fonts/OFL-Outfit.txt.
import { css, unsafeCSS } from 'lit'
import { accents } from './accents'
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
    --ad-selected: #101212;
    --ad-on-selected: #fff7f5;
    --ad-outline: inset 0 0 0 1px rgba(var(--ad-on-surface), 0.22);
    --ad-glass-rim: inset 0 0 0 1px var(--ad-edge), inset 0 1px 0 var(--ad-glass-hi);
    --ad-surface: #f8f7f5;
    --ad-surface-variant: #e4e1dc;
    --ad-on-surface: 4, 6, 6;
    --ad-primary: ${unsafeCSS(accents.noir.light)};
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
    --ad-selected: #fff7f5;
    --ad-on-selected: #101212;
    --ad-surface: #121414;
    --ad-surface-variant: #1d2020;
    --ad-on-surface: 238, 236, 233;
    --ad-primary: ${unsafeCSS(accents.noir.dark)};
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

  /* Selection is neutral, leaving mint and amber for device state. */
  :host([noir]) :is(.seg[role=group], .range[role=group], .presets) { background: transparent; gap: 6px; }
  :host([noir]) nav.tabs { gap: 6px; }
  :host([noir]) nav.tabs button { padding: 8px 14px; border: 0; border-radius: var(--ad-pill); box-shadow: var(--ad-outline); }
  :host([noir]) nav.tabs button[aria-current=true] { background: var(--ad-selected); color: var(--ad-on-selected); box-shadow: none; }
  :host([noir]) :is(.chip[aria-pressed], .chip[aria-expanded], .chip.quiet, .alarm:not(.error), .tab, .range button, .seg button, .presets button, button.seg:not(.ask)) {
    border-radius: var(--ad-pill); background: transparent; box-shadow: var(--ad-outline);
  }
  :host([noir]) :is(.chip, .tab, .range button, .seg button, .presets button, button.seg:not(.ask)):is([aria-pressed=true], [aria-selected=true], [aria-expanded=true]) {
    background: var(--ad-selected); color: var(--ad-on-selected); box-shadow: none;
  }
  :host([noir]) :is(.chip[aria-pressed=true], .chip[aria-expanded=true], .tab[aria-selected=true]) ha-icon { color: inherit; }
  :host([noir]) .tab[aria-selected=true] .n { background: color-mix(in srgb, currentColor 12%, transparent); }
  :host([noir]) .tab[aria-selected=true] .lit { color: #ffae56; }
  :host([noir][dark]) .tab[aria-selected=true] .lit { color: #984300; }

  :host([noir]) :is(button.back, button.backlink):has(ha-icon) { background: transparent; opacity: 1; padding: 0; }
  :host([noir]) :is(button.back, button.backlink) ha-icon {
    display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%;
    background: var(--ad-glass-bg); box-shadow: var(--ad-glass-rim);
  }
  :host([noir]) :is(button.gear, button.close, header button.icon, nav button.search, .menu-wrap button.icon-btn) {
    box-sizing: border-box; width: 44px; height: 44px; border-radius: 50%; opacity: 1;
    background: var(--ad-glass-bg); box-shadow: var(--ad-glass-rim);
  }
  :host([noir]) :is(button.gear, button.close, header button.icon, nav button.search, .menu-wrap button.icon-btn):hover {
    background: rgba(var(--ad-on-surface), 0.12);
  }

  /* Climate rows put the switch role on the entire row. */
  :host([noir]) :is(.switch[role=switch], [role=switch] > .switch) {
    position: relative; width: 52px; height: 30px; border-radius: var(--ad-pill);
    background: var(--ad-surface-variant); box-shadow: var(--ad-outline);
  }
  :host([noir]) :is(.switch[role=switch], [role=switch] > .switch)::after {
    content: ''; position: absolute; border-radius: 50%; background: #fff;
    width: 24px; height: 24px; top: 3px; left: 3px; box-shadow: 0 2px 5px rgba(0, 0, 0, 0.26);
  }
  :host([noir]) :is(.switch[aria-checked=true], [aria-checked=true] > .switch) {
    background: rgb(var(--ad-primary)); box-shadow: none;
  }
  :host([noir]) :is(.switch[aria-checked=true], [aria-checked=true] > .switch)::after { transform: translateX(22px); }
  :host([noir]) .switch[role=switch] ha-icon { display: none; }
  :host([noir]) .switch.lamp[aria-checked=true] { background: rgb(var(--ad-warning)); }
  :host([noir]) .switch.ask { box-shadow: inset 0 0 0 2px rgb(var(--ad-warning)); }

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

/* Only device and music ranges. Clip the thumb's left shadow to a 2px line so the fill
 * follows native drag and keyboard input without mirroring the value in JavaScript. */
export const noirRange = css`
  :host([noir]) input[type=range]:not(.progress input) {
    appearance: none; height: 28px; padding: 0; overflow: hidden;
    background: linear-gradient(rgba(var(--ad-on-surface), 0.18) 0 0) center / 100% 2px no-repeat;
  }
  :host([noir]) input[type=range]:not(.progress input)::-webkit-slider-thumb {
    appearance: none; width: 18px; height: 18px; border-radius: 50%; background: #fff;
    box-shadow: inset 0 0 0 1px var(--ad-edge), calc(-100vw - 18px) 0 0 100vw var(--ad-selected);
    clip-path: polygon(-100vw 8px, 0 8px, 0 0, 100% 0, 100% 100%, 0 100%, 0 10px, -100vw 10px);
  }
  :host([noir]) input[type=range]:not(.progress input)::-moz-range-progress { height: 2px; background: var(--ad-selected); }
  :host([noir]) input[type=range]:not(.progress input)::-moz-range-thumb { width: 18px; height: 18px; border: 0; border-radius: 50%; background: #fff; box-shadow: inset 0 0 0 1px var(--ad-edge); }
`
