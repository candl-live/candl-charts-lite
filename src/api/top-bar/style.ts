import { ensureStyleElement } from '../html'
import { TOP_BAR_HEIGHT } from '../top-bar-options'
import { svg } from '../ui-tokens'

export { paint } from '../ui-tokens'

// The top bar and its drop-downs, in the bars' shared colours (ui-tokens.ts).
const STYLE = `
/* The bar is 40 high, 4 px in from the container's top and sides, on the chart's ground. */
.candl-topbar { position: absolute; z-index: 7; top: 0; left: 0; right: 0; height: ${TOP_BAR_HEIGHT}px; display: flex; align-items: center; gap: 4px; padding: 4px 8px 0; background: var(--cb-chart); color: var(--cb-muted); font-size: 13px; line-height: normal; overflow-x: auto; scrollbar-width: none; }
.candl-topbar::-webkit-scrollbar { display: none; }
.candl-topbar::before { content: ''; position: absolute; z-index: -1; top: 4px; left: 4px; right: 4px; bottom: 0; background: var(--cb-bg); border-radius: 4px; box-shadow: var(--cb-bar-shadow); pointer-events: none; }
.candl-topbar-sep { flex: none; display: block; width: 1px; height: 16px; background: var(--cb-border); }
.candl-topbar-spacer { flex: 1 1 auto; min-width: 4px; }
.candl-topbar .candl-topbar-symbol { flex: none; display: inline-flex; align-items: center; justify-content: flex-start; gap: 5px; height: 32px; padding: 0 8px; max-width: 240px; overflow: hidden; white-space: nowrap; border-radius: 4px; }
.candl-topbar-symbol[hidden] { display: none; }
.candl-topbar .candl-topbar-symbol strong { font-weight: 600; overflow: hidden; text-overflow: ellipsis; translate: 0 -0.03em; }
.candl-topbar-logo { width: 18px; height: 18px; border-radius: 50%; flex: none; object-fit: cover; }
.candl-topbar button, .candl-pop button { display: inline-flex; align-items: center; justify-content: center; gap: 5px; border: 0; border-radius: 4px; background: transparent; color: inherit; font: inherit; cursor: pointer; }
.candl-topbar button { flex: none; height: 32px; min-width: 32px; padding: 0 8px; white-space: nowrap; }
.candl-topbar button > strong { font-weight: 400; translate: 0 -0.085em; }
.candl-topbar button[data-item="periods"] > strong { translate: 0 -0.03em; }
.candl-topbar button[data-item="indicators"] > strong { font-size: 14px; }
.candl-topbar button[data-item="desktops"] > strong { max-width: 140px; overflow: hidden; text-overflow: ellipsis; }
.candl-topbar button:is([data-item="layout"], [data-item="chartType"], [data-item="screenshot"], [data-item="fullscreen"], [data-item="theme"], [data-item="apiProviderKey"], [data-custom]) { width: 32px; padding: 0; }
.candl-topbar .candl-apikey.has-ended { position: relative; }
.candl-topbar .candl-apikey.has-ended::after { content: ''; position: absolute; top: 6px; right: 6px; width: 6px; height: 6px; border-radius: 50%; background: #ff4d5e; }
.candl-topbar .candl-apikey-ended { max-width: 260px; overflow: hidden; text-overflow: ellipsis; font-size: 13px; color: #ff4d5e; }
.candl-topbar button:hover { color: var(--cb-fg); background: var(--cb-hover); }
.candl-topbar button[aria-expanded="true"] { color: var(--cb-fg); background: var(--cb-active); }
.candl-topbar .has-more { position: relative; }
.candl-topbar .has-more::after { content: ''; position: absolute; right: 2px; bottom: 2px; border-left: 4px solid transparent; border-bottom: 4px solid currentColor; opacity: 0.45; pointer-events: none; }
.candl-topbar .has-more:hover::after, .candl-topbar .has-more[aria-expanded="true"]::after { opacity: 0.9; }
.candl-topbar svg, .candl-pop svg { width: 24px; height: 24px; flex: none; }
.candl-pop { position: absolute; z-index: 21; width: 264px; max-width: calc(100% - 16px); padding: 4px; overflow-y: auto; background: var(--cb-bg); color: var(--cb-muted); border-radius: 4px; box-shadow: var(--cb-shadow); font-size: 13px; line-height: normal; }
.candl-pop[hidden] { display: none; }
.candl-pop-types { width: 460px; }
.candl-pop-types > [role="menu"] { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; gap: 10px; }
.candl-pop-types .candl-pop-section + .candl-pop-section { margin-top: 0; }
.candl-pop-section + .candl-pop-section { margin-top: 4px; }
.candl-pop .candl-pop-toggle { width: 100%; height: 28px; padding: 0 7px 0 8px; justify-content: space-between; color: var(--cb-hint); font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; }
.candl-pop .candl-pop-toggle:hover, .candl-pop .candl-pop-toggle:focus-visible { background: transparent; color: var(--cb-fg); }
.candl-pop-toggle svg { width: 16px; height: 16px; transform: rotate(180deg); }
.candl-pop-section.is-folded .candl-pop-toggle svg { transform: none; }
.candl-pop-section.is-folded .candl-pop-list { display: none; }
.candl-pop-heading { margin: 0; padding: 10px 8px 4px; color: var(--cb-hint); font-size: 11px; font-weight: 500; letter-spacing: 0.06em; text-transform: uppercase; }
.candl-pop .candl-pop-choice { width: 100%; min-height: 32px; padding: 4px 8px; justify-content: flex-start; gap: 8px; font-size: 14px; color: var(--cb-muted); text-align: left; }
.candl-pop-types .candl-pop-choice { padding: 6px 8px; gap: 11px; }
.candl-pop-types .candl-pop-choice + .candl-pop-choice { margin-top: 2px; }
.candl-pop .candl-pop-choice > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.candl-pop .candl-pop-choice:hover { color: var(--cb-fg); background: var(--cb-hover); }
.candl-pop .candl-pop-choice[aria-checked="true"] { color: var(--cb-fg); background: var(--cb-active); }
.candl-pop-custom { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 6px; align-items: center; margin-top: 8px; }
.candl-pop-custom :is(input, select) { min-width: 0; height: 32px; padding: 0 8px; border: 0; outline: 0; border-radius: 4px; background: var(--cb-field); color: var(--cb-fg); font: inherit; }
.candl-pop-custom select { appearance: none; -webkit-appearance: none; padding-right: 30px; background: var(--cb-field) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23a3a3a3' stroke-width='1.25' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M7 10l5 5 5-5'/%3E%3C/svg%3E") no-repeat right 6px center / 20px 20px; }
.candl-pop-custom select option { background: var(--cb-bg); color: var(--cb-fg); }
.candl-pop-custom input[aria-invalid="true"] { box-shadow: inset 0 0 0 1px #ff4d5e; }
.candl-pop .candl-pop-custom button { min-height: 32px; height: 32px; padding: 4px 8px; font-size: 14px; color: var(--cb-muted); }
.candl-pop .candl-pop-custom button:hover { color: var(--cb-fg); background: var(--cb-hover); }
.candl-pop.is-sheet { left: 0 !important; right: 0; bottom: 0; top: auto !important; width: auto; max-width: none; max-height: 85% !important; padding: 8px 8px 12px; border-radius: 10px 10px 0 0; }
.candl-pop-types.is-sheet > [role="menu"] { grid-template-columns: minmax(0, 1fr); }
`

export const ensureStyle = (): void => ensureStyleElement('candl-charts-top-bar', STYLE)

/** The top bar's icons, on the 24 px grid. */
export const ICONS = {
  // A chart of its own's layout (one chart) and desktops buttons: as a workspace draws them.
  layout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="5.5" y="6.5" width="14" height="12" rx="1.5"/></svg>',
  desktop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.5 14.5V18.5M9.5 18.5H15.5"/><rect x="5.5" y="5.5" width="14" height="9" rx="1.5"/></svg>',
  indicators: svg('<g opacity="0.6"><path d="M5.5 19.5V16.5M9.5 19.5V13.5M13.5 19.5V15.5M17.5 19.5V11.5"/></g><path d="M3.5 12.5C6 12.5 7.5 8.5 10 8.5C12.5 8.5 13.5 11.5 15.5 9.5L17.09 7.91"/><circle cx="18.5" cy="6.5" r="2"/>'),
  key: svg('<circle cx="8.5" cy="15.5" r="3.5"/><path d="M11 13L19.5 4.5M16.5 7.5L19 10M14 10L16 12"/>'),
  camera: svg('<path d="M6 8.5H8L9.5 6.5H15.5L17 8.5H19A1.5 1.5 0 0 1 20.5 10V17A1.5 1.5 0 0 1 19 18.5H6A1.5 1.5 0 0 1 4.5 17V10A1.5 1.5 0 0 1 6 8.5Z"/><circle cx="12.5" cy="13.5" r="3"/>'),
  maximize: svg('<path d="M4.5 9.5V4.5H9.5"/><path d="M15.5 4.5H20.5V9.5"/><path d="M20.5 15.5V20.5H15.5"/><path d="M9.5 20.5H4.5V15.5"/>'),
  minimize: svg('<path d="M9.5 4.5V9.5H4.5"/><path d="M15.5 4.5V9.5H20.5"/><path d="M20.5 15.5H15.5V20.5"/><path d="M4.5 15.5H9.5V20.5"/>'),
  download: svg('<path d="M12.5 4.5V15.5M5.5 19.5H19.5"/><path d="M8 11L12.5 15.5 17 11"/>'),
  copy: svg('<g opacity="0.6"><path d="M5.5 15.5H5A1.5 1.5 0 0 1 3.5 14V5A1.5 1.5 0 0 1 5 3.5H14A1.5 1.5 0 0 1 15.5 5V5.5"/></g><rect x="8.5" y="8.5" width="11" height="11" rx="1.5"/>'),
  open: svg('<path d="M11.5 12.5L20.5 3.5"/><path d="M11.5 5.5H6.5A2 2 0 0 0 4.5 7.5V17.5A2 2 0 0 0 6.5 19.5H16.5A2 2 0 0 0 18.5 17.5V12.5"/><path d="M14.5 3.5H20.5V9.5"/>'),
  moon: svg('<path d="M12 4a6 6 0 0 0 8 8 8 8 0 1 1-8-8Z"/>'),
  sun: svg('<path d="M12.5 4.5V6.5M12.5 18.5V20.5M4.5 12.5H6.5M18.5 12.5H20.5M6.8 6.8L8.2 8.2M16.8 16.8L18.2 18.2M6.8 18.2L8.2 16.8M16.8 8.2L18.2 6.8"/><circle cx="12.5" cy="12.5" r="3.5"/>'),
  chevron: svg('<path d="m7 10 5 5 5-5"/>'),
  search: svg('<circle cx="11" cy="11" r="6.5"/><path d="M16 16L20.5 20.5"/>'),
}
