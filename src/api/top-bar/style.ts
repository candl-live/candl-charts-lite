import type { ChartColors } from '../../chart/themes'
import { ensureStyleElement } from '../html'
import { TOP_BAR_HEIGHT } from '../top-bar-options'

const FONT = '13px/1.3 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'

// The colours come from the chart (its theme and styles), set on each element as --cb-*.
const STYLE = `
.candl-topbar, .candl-imenu { --cb-hover: color-mix(in srgb, var(--cb-fg) 8%, var(--cb-bg)); --cb-on: color-mix(in srgb, var(--cb-accent) 16%, var(--cb-bg)); --cb-shadow: 0 8px 24px rgba(20, 24, 36, 0.16); color: var(--cb-fg); font: ${FONT}; box-sizing: border-box; }
.candl-topbar[data-theme="dark"], .candl-imenu[data-theme="dark"] { --cb-shadow: 0 8px 24px rgba(0, 0, 0, 0.45); }
.candl-topbar *, .candl-imenu * { box-sizing: border-box; }
.candl-topbar { position: absolute; z-index: 7; top: 0; left: 0; right: 0; height: ${TOP_BAR_HEIGHT}px; display: flex; align-items: center; gap: 2px; padding: 0 6px; background: var(--cb-bg); border-bottom: 1px solid var(--cb-border); overflow-x: auto; scrollbar-width: none; }
.candl-topbar::-webkit-scrollbar { display: none; }
.candl-topbar-group { display: flex; align-items: center; gap: 1px; }
.candl-topbar-sep { flex: none; width: 1px; height: 20px; margin: 0 6px; background: var(--cb-border); }
.candl-topbar-spacer { flex: 1 1 auto; min-width: 6px; }
.candl-topbar button, .candl-imenu button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; border: 0; border-radius: 4px; background: transparent; color: inherit; font: inherit; cursor: pointer; }
.candl-topbar button { flex: none; height: 30px; min-width: 30px; padding: 0 7px; white-space: nowrap; }
.candl-topbar button:hover, .candl-imenu button:hover { background: var(--cb-hover); }
.candl-topbar button[aria-pressed="true"], .candl-topbar button[aria-expanded="true"] { background: var(--cb-on); color: var(--cb-accent); }
.candl-topbar button:focus-visible, .candl-imenu button:focus-visible, .candl-imenu input:focus-visible { outline: 1px solid var(--cb-accent); outline-offset: -1px; }
.candl-topbar svg, .candl-imenu svg { width: 18px; height: 18px; flex: none; }
.candl-imenu { position: absolute; z-index: 21; display: flex; flex-direction: column; width: 360px; max-width: calc(100% - 16px); padding: 0; background: var(--cb-bg); border: 1px solid var(--cb-border); border-radius: 6px; box-shadow: var(--cb-shadow); overflow: hidden; }
.candl-imenu[hidden] { display: none; }
.candl-imenu.is-sheet { left: 0 !important; right: 0; bottom: 0; top: auto !important; width: auto; max-width: none; max-height: 85% !important; border-radius: 10px 10px 0 0; border-width: 1px 0 0; }
.candl-imenu-head { display: flex; align-items: center; justify-content: space-between; padding: 8px 8px 4px 12px; }
.candl-imenu-head h3 { margin: 0; font-size: 14px; font-weight: 600; }
.candl-imenu-head button { width: 28px; height: 28px; padding: 0; }
.candl-imenu-search { margin: 4px 10px 8px; padding: 6px 9px; border: 1px solid var(--cb-border); border-radius: 4px; background: var(--cb-bg); color: inherit; font: inherit; }
.candl-imenu-body { flex: 1 1 auto; overflow-y: auto; padding: 0 4px 6px; }
.candl-imenu h4, .candl-imenu-heading { margin: 8px 8px 4px; font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--cb-hint); }
.candl-imenu-option { display: flex; align-items: baseline; gap: 8px; padding: 6px 8px; border-radius: 4px; cursor: pointer; }
.candl-imenu-option:hover, .candl-imenu-option.is-active { background: var(--cb-hover); }
.candl-imenu-option.is-active { box-shadow: inset 2px 0 0 var(--cb-accent); }
.candl-imenu-option b { font-weight: 600; min-width: 64px; }
.candl-imenu-option span { color: var(--cb-hint); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.candl-imenu-empty { margin: 8px; color: var(--cb-hint); }
.candl-imenu-on ul { list-style: none; margin: 0; padding: 0; }
.candl-imenu-row { display: flex; align-items: center; gap: 2px; padding: 2px 4px 2px 8px; border-radius: 4px; }
.candl-imenu-row:hover { background: var(--cb-hover); }
.candl-imenu-row > span { flex: 1 1 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.candl-imenu-row.is-hidden > span { opacity: 0.5; }
.candl-imenu-row button { width: 28px; height: 28px; padding: 0; }
.candl-imenu-row button[aria-expanded="true"] { color: var(--cb-accent); }
.candl-imenu-inputs { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 6px 10px; padding: 4px 8px 10px; }
.candl-imenu-inputs label { display: flex; flex-direction: column; gap: 2px; font-size: 12px; color: var(--cb-hint); }
.candl-imenu-inputs input { padding: 4px 6px; border: 1px solid var(--cb-border); border-radius: 4px; background: var(--cb-bg); color: var(--cb-fg); font: inherit; }
.candl-imenu-inputs input[aria-invalid="true"] { border-color: #e53935; }
`

export const ensureStyle = (): void => ensureStyleElement('candl-charts-top-bar', STYLE)

/** The chart's colours on an element, for its styles to use. */
export function paint(element: HTMLElement, theme: 'light' | 'dark', colors: ChartColors): void {
  element.dataset.theme = theme
  element.style.setProperty('--cb-bg', colors.bg)
  element.style.setProperty('--cb-fg', colors.text)
  element.style.setProperty('--cb-hint', colors.mutedText)
  element.style.setProperty('--cb-border', colors.separator)
  element.style.setProperty('--cb-accent', colors.accent)
}

const svg = (path: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`

export const ICONS = {
  indicators: svg('<path d="M3 17l5-6 4 4 8-9"/><path d="M15 6h5v5"/>'),
  moon: svg('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>'),
  camera: svg('<path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  eye: svg('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>'),
  eyeOff: svg('<path d="M4 4l16 16M9.9 5.7A9.8 9.8 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3.2 3.9M6.3 7.6A15.6 15.6 0 0 0 2.5 12S6 18.5 12 18.5a9.4 9.4 0 0 0 4.3-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>'),
  remove: svg('<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>'),
  sliders: svg('<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>'),
}
