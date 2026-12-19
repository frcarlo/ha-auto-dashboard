// The parts the detail windows share (lock, vacuum, sensor): a large round disc with the device's state in its
// color, round buttons with a word beneath like on a phone's control centre, readings as rows and choices as chips.
// After Phenomenon Studio's "Sentry" shot on Dribbble.
import { css } from 'lit'

export const detail = css`
  :host { display: block; }
  .wrap { display: flex; flex-direction: column; align-items: center; gap: 20px; padding: 4px 0 8px; }
  button { font: inherit; color: inherit; }

  /*
   * The disc: the state's color as a soft ring and glow, the icon large in the middle. --tone is an rgb triplet
   * (--ad-success, --ad-warning, --ad-error, …), set by the card.
   */
  .disc {
    all: unset; box-sizing: border-box; position: relative; width: min(200px, 56vw); aspect-ratio: 1; border-radius: 50%;
    display: grid; place-items: center; cursor: default; isolation: isolate;
    background: radial-gradient(circle at 50% 35%, rgba(var(--tone), 0.22), rgba(var(--tone), 0.06) 60%, transparent 72%);
    box-shadow: inset 0 0 0 2px rgba(var(--tone), 0.55), 0 0 42px rgba(var(--tone), 0.22);
    transition: box-shadow 0.4s ease, background 0.4s ease;
  }
  button.disc { cursor: pointer; }
  button.disc:active { transform: scale(0.98); }
  .disc:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 6px; }
  .disc[disabled] { cursor: default; }
  .disc ha-icon { --mdc-icon-size: 72px; color: rgb(var(--tone)); filter: drop-shadow(0 0 16px rgba(var(--tone), 0.5)); }
  /* Waiting for HA: the ring turns */
  .disc.busy::after {
    content: ''; position: absolute; inset: -8px; border-radius: 50%; border: 3px solid transparent;
    border-top-color: rgb(var(--tone)); animation: ad-turn 1s linear infinite;
  }
  /* Working (a vacuum cleaning): the ring breathes */
  .disc.working { animation: ad-breathe 2.4s ease-in-out infinite; }
  @keyframes ad-turn { to { transform: rotate(1turn); } }
  @keyframes ad-breathe { 50% { box-shadow: inset 0 0 0 2px rgba(var(--tone), 0.9), 0 0 64px rgba(var(--tone), 0.4); } }
  @media (prefers-reduced-motion: reduce) { .disc.busy::after, .disc.working { animation: none; } }

  .state { display: flex; flex-direction: column; align-items: center; gap: 4px; text-align: center; margin-top: -4px; }
  .state strong { font-size: var(--ad-fs-l); font-weight: 600; }
  .state .tone { color: rgb(var(--tone)); }
  .state .armed { color: rgb(var(--ad-warning)); }
  .facts { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 14px; font-size: var(--ad-fs-s); opacity: var(--ad-o2); }
  .facts span { display: inline-flex; align-items: center; gap: 3px; font-variant-numeric: tabular-nums; }
  .facts ha-icon { --mdc-icon-size: 16px; }
  .facts .alert { color: rgb(var(--ad-error)); opacity: 1; }

  /* Round buttons with their word beneath */
  .actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 14px 18px; }
  .act {
    all: unset; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; gap: 6px; width: 72px;
    cursor: pointer; font-size: var(--ad-fs-xs); text-align: center; -webkit-tap-highlight-color: transparent;
  }
  .act .ring {
    width: 56px; height: 56px; border-radius: 50%; display: grid; place-items: center;
    background: rgba(var(--ad-on-surface), 0.07); box-shadow: inset 0 0 0 1px rgba(var(--ad-on-surface), 0.1);
    transition: background 0.2s ease, color 0.2s ease, box-shadow 0.2s ease;
  }
  .act ha-icon { --mdc-icon-size: 24px; }
  .act:active .ring { background: rgba(var(--ad-on-surface), 0.16); }
  .act:focus-visible .ring { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
  .act[aria-pressed=true] .ring { background: rgb(var(--ad-primary)); color: rgb(var(--ad-on-primary)); box-shadow: 0 6px 18px rgba(var(--ad-primary), 0.35); }
  /* Asks for a second tap: the button turns into the warning */
  .act.armed .ring { background: rgb(var(--ad-warning)); color: #fff; box-shadow: 0 6px 18px rgba(var(--ad-warning), 0.4); }
  .act.armed span { color: rgb(var(--ad-warning)); }
  .act[disabled] { opacity: 0.4; cursor: default; }

  .section { width: 100%; }
  .label { font-size: var(--ad-fs-s); opacity: var(--ad-o2); margin-bottom: 8px; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .chip {
    all: unset; box-sizing: border-box; display: inline-flex; align-items: center; gap: 6px; min-height: 38px; padding: 0 14px; cursor: pointer;
    border-radius: var(--ad-pill, 999px); font-size: var(--ad-fs-s); background: rgba(var(--ad-on-surface), 0.06);
    box-shadow: inset 0 0 0 1px rgba(var(--ad-on-surface), 0.08);
  }
  .chip[aria-pressed=true] { background: rgb(var(--ad-primary)); color: rgb(var(--ad-on-primary)); box-shadow: none; }
  .chip:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; }
  .chip[disabled] { opacity: 0.4; cursor: default; }

  /* Readings: icon, name, value; a tap opens the reading's own window */
  .rows { width: 100%; display: flex; flex-direction: column; border-radius: 18px; overflow: hidden; background: rgba(var(--ad-on-surface), 0.04); }
  .row {
    all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 8px 14px; cursor: pointer;
  }
  .row + .row { border-top: 1px solid rgba(var(--ad-on-surface), 0.06); }
  .row:hover { background: rgba(var(--ad-on-surface), 0.04); }
  .row:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: -2px; }
  .row ha-icon { --mdc-icon-size: 20px; opacity: var(--ad-o2); }
  .row .n { flex: 1; min-width: 0; font-size: var(--ad-fs-s); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .row .v { font-size: var(--ad-fs-s); font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .row .v.alert { color: rgb(var(--ad-error)); }

  .note { font-size: var(--ad-fs-s); opacity: var(--ad-o2); text-align: center; max-width: 36ch; }
  .link {
    all: unset; cursor: pointer; font-size: var(--ad-fs-s); color: rgb(var(--ad-primary)); font-weight: 500;
  }
  .link:focus-visible { outline: 2px solid rgb(var(--ad-primary)); outline-offset: 2px; border-radius: 4px; }
`

export const detailFields = css`
  .wrap { --tone: var(--ad-primary); overflow-wrap: anywhere; }
  .state, .chip { max-width: 100%; }
  .chips { justify-content: center; }
  .field { display: flex; flex-direction: column; width: 100%; gap: 6px; font-size: var(--ad-fs-s); }
  input, select, progress {
    box-sizing: border-box; width: 100%; min-width: 0; margin: 0; accent-color: rgb(var(--ad-primary));
    color-scheme: light;
  }
  :host([dark]) :is(input, select) { color-scheme: dark; }
  input:not([type=range]), select {
    background: rgba(var(--ad-on-surface), .06); color: inherit; font: inherit; font-size: 16px;
    border: 1px solid rgba(var(--ad-on-surface), .14); border-radius: var(--ad-pill, 16px); padding: 10px 16px;
  }
  option { background: Canvas; color: CanvasText; }
  input[type=range] { height: 32px; }
  .submit { background: rgb(var(--ad-primary)); color: rgb(var(--ad-on-primary)); }
`
