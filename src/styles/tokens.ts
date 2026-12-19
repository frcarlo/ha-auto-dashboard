// HArmony palette (nuxt/plugins/vuetify.ts) and card surface (assets/css/main.css).
import { css, unsafeCSS } from 'lit'
import { accents } from './accents'
import { paper } from './paper'
import { noir } from './noir'

export const tokens = css`
  :host {
    --ad-bg: #f8fafc;
    --ad-surface: #ffffff;
    --ad-surface-variant: #f1f5f9;
    --ad-on-surface: 15, 23, 42;
    --ad-primary: ${unsafeCSS(accents.harmony.light)};
    --ad-on-primary: 255, 255, 255;
    --ad-warning: 217, 119, 6;
    --ad-info: 37, 99, 235;
    --ad-success: 22, 163, 74;
    --ad-error: 220, 38, 38;
    --ad-radius: 24px;
    /* Chips and pills: fully round here, squared in the paper look */
    --ad-pill: 999px;
    --ad-shadow: 0 10px 28px rgba(148, 163, 184, 0.08);
    --ad-glass-bg: rgba(255, 255, 255, 0.56);
    --ad-glass-blur: blur(30px) saturate(140%);
    --ad-glass-hi: rgba(255, 255, 255, 0.72);
    --ad-glass-shadow: 0 8px 24px rgba(0, 0, 0, 0.06);
    /* Six type sizes, about a fourth apart: caption, secondary, body, heading, value, display */
    --ad-fs-xs: 11px;
    --ad-fs-s: 13px;
    --ad-fs-m: 15px;
    --ad-fs-l: 20px;
    --ad-fs-xl: 28px;
    --ad-fs-2xl: 44px;
    /* Three text levels: full, secondary, quiet. Set as opacity, so they work on every color and on photos */
    --ad-o2: 0.72;
    --ad-o3: 0.52;
    color: rgb(var(--ad-on-surface));
    font-family: var(--ha-font-family-body, Roboto, system-ui, sans-serif);
    font-size: 14px;
    -webkit-tap-highlight-color: transparent;
  }
  :host([dark]) {
    --ad-bg: #0f172a;
    --ad-surface: #1e293b;
    --ad-surface-variant: #334155;
    --ad-on-surface: 241, 245, 249;
    --ad-primary: ${unsafeCSS(accents.harmony.dark)};
    --ad-warning: 245, 158, 11;
    --ad-info: 59, 130, 246;
    --ad-success: 34, 197, 94;
    --ad-error: 239, 68, 68;
    --ad-shadow: none;
    --ad-glass-bg: rgba(30, 41, 59, 0.46);
    --ad-glass-hi: rgba(255, 255, 255, 0.08);
    /* On dark, depth comes from the surface and the hairline, not from a shadow */
    --ad-glass-shadow: 0 0 0 transparent;
  }
  /* Frosted glass over a photo: the page shines through, so quieter text needs more ink to stay readable */
  :host([glass]) { --ad-o2: 0.8; --ad-o3: 0.62; }

  .card {
    position: relative;
    box-sizing: border-box;
    height: 100%;
    overflow: hidden;
    isolation: isolate;
    border-radius: var(--ad-radius);
    background: var(--ad-surface);
    box-shadow: var(--ad-shadow);
    transition: background 0.4s ease;
  }
  /* Frosted glass like iOS: the blurred page shines through, a hairline edge, a faint light along the top */
  :host([glass]) .card {
    background: var(--ad-glass-bg);
    backdrop-filter: var(--ad-glass-blur);
    -webkit-backdrop-filter: var(--ad-glass-blur);
    box-shadow: var(--ad-glass-shadow), inset 0 0 0 1px rgba(var(--ad-on-surface), 0.08), inset 0 1px 0 var(--ad-glass-hi);
  }
  /* Asked for less transparency: solid surfaces again */
  @media (prefers-reduced-transparency: reduce) {
    :host([glass]) { --ad-glass-bg: var(--ad-surface); --ad-glass-blur: none; }
  }

  /* Switched and waiting for HA: a short bar runs along the bottom edge until the new state arrives */
  .sweep {
    position: absolute; left: 0; right: 0; bottom: 0; z-index: 2; height: 3px; overflow: hidden; pointer-events: none;
    background: rgba(var(--ad-primary), 0.18);
  }
  .sweep::before {
    content: ''; position: absolute; top: 0; bottom: 0; left: 0; width: 40%; border-radius: 3px;
    background: rgb(var(--ad-primary)); animation: ad-sweep 1.1s cubic-bezier(0.45, 0, 0.55, 1) infinite;
  }
  @keyframes ad-sweep { from { transform: translateX(-100%); } to { transform: translateX(250%); } }
  @keyframes ad-wait { to { opacity: 0.35; } }
  @media (prefers-reduced-motion: reduce) {
    .sweep::before { animation: none; width: 100%; opacity: 0.6; }
  }

  ha-icon { --mdc-icon-size: 20px; display: inline-flex; }

  /* Round status button: tonal when idle, flat in its color when active */
  .dot {
    all: unset;
    box-sizing: border-box;
    width: 28px;
    height: 28px;
    flex: 0 0 28px;
    border-radius: 50%;
    display: inline-grid;
    place-items: center;
    cursor: pointer;
    background: rgba(var(--ad-on-surface), 0.08);
    color: rgba(var(--ad-on-surface), 0.55);
    transition: background 0.3s ease, color 0.3s ease;
  }
  .dot ha-icon { --mdc-icon-size: 16px; }
  .dot:focus-visible, .btn:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
  .dot.primary { background: rgb(var(--ad-primary)); color: rgb(var(--ad-on-primary)); }
  .dot.warning { background: rgb(var(--ad-warning)); color: #fff; }
  .dot.info { background: rgb(var(--ad-info)); color: #fff; }
  .dot.error { background: rgb(var(--ad-error)); color: #fff; }
  .dot.success { background: rgb(var(--ad-success)); color: #fff; }

  .btn {
    all: unset;
    box-sizing: border-box;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    display: inline-grid;
    place-items: center;
    cursor: pointer;
    background: rgba(var(--ad-on-surface), 0.08);
    color: rgba(var(--ad-on-surface), 0.8);
  }
  .btn ha-icon { --mdc-icon-size: 18px; }
  .btn:active { background: rgba(var(--ad-on-surface), 0.16); }
  .btn[disabled] { opacity: 0.35; pointer-events: none; }

  .name {
    font-size: var(--ad-fs-s);
    font-weight: 500;
    opacity: var(--ad-o2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* Large values are thin with figures of equal width, so a clock or a temperature does not jump as it counts */
  .big {
    font-size: var(--ad-fs-xl);
    font-weight: 300;
    letter-spacing: -0.04em;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
  .unit { font-size: var(--ad-fs-s); opacity: var(--ad-o3); margin-left: 1px; letter-spacing: 0; }
  .tag {
    font-size: var(--ad-fs-xs);
    font-weight: 600;
    opacity: var(--ad-o3);
  }
  .tag.on { color: rgb(var(--ad-warning)); opacity: 0.9; }

  /* The paper look sits on top of everything above */
  ${paper}
  /* So does noir */
  ${noir}
`
