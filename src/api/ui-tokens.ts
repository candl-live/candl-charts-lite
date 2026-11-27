import type { ChartColors } from '../chart/themes'
import { ensureStyleElement } from './html'

/** The default accent: with it, accent-coloured text takes the tints chosen for it; another accent gets them mixed from it. */
const ACCENT = '#7c3aed'

/**
 * The colours, type and line weight every bar and menu round the chart shares
 * (the top bar, the drawing sidebar, the bottom bar, the right bar, their menus),
 * in each theme. The chart's own ground and accent come from the chart (paint).
 */
const TOKENS = `
.candl-ui { --cb-bg: #1f1f1f; --cb-hover: #333333; --cb-fg: #ffffff; --cb-muted: #dbdbdb; --cb-hint: #a3a3a3; --cb-border: rgba(255, 255, 255, 0.13); --cb-active: rgba(255, 255, 255, 0.13); --cb-accent-fg: #ffffff; --cb-accent-text: #c8b6fe; --cb-ring: rgba(255, 255, 255, 0.82); --cb-field: color-mix(in srgb, var(--cb-fg) 6%, transparent); --cb-shadow: none; --cb-bar-shadow: none; color-scheme: dark; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; box-sizing: border-box; }
.candl-ui[data-theme="light"] { --cb-bg: #ffffff; --cb-hover: #eef2f8; --cb-fg: #0f0f0f; --cb-muted: #0f0f0f; --cb-hint: #5f626c; --cb-border: #d7dbe3; --cb-active: rgba(23, 26, 44, 0.1); --cb-accent-text: #6d28d9; --cb-ring: rgba(23, 26, 44, 0.72); --cb-shadow: 0 12px 32px rgba(20, 31, 56, 0.14), 0 2px 8px rgba(20, 31, 56, 0.08); --cb-bar-shadow: 0 2px 12px rgba(20, 31, 56, 0.16); color-scheme: light; }
.candl-ui[data-accent] { --cb-accent-text: color-mix(in srgb, var(--cb-accent) 40%, #ffffff); }
.candl-ui[data-accent][data-theme="light"] { --cb-accent-text: color-mix(in srgb, var(--cb-accent) 85%, #000000); }
.candl-ui *, .candl-ui *::before, .candl-ui *::after { box-sizing: border-box; }
.candl-ui button { font: inherit; color: inherit; }
.candl-ui button:focus:not(:focus-visible) { outline: none; }
.candl-ui :is(button, input, select, [tabindex]):focus-visible { outline: 2px solid var(--cb-ring); outline-offset: -2px; }
.candl-ui svg :is(path, circle, ellipse, line, polyline, polygon, rect) { stroke-width: 1px; vector-effect: non-scaling-stroke; }
.candl-ui strong, .candl-ui b { font-weight: 600; }
`

export const ensureTokens = (): void => ensureStyleElement('candl-charts-ui', TOKENS)

/** An element in the bars' look, in `theme`, with the chart's ground and accent. */
export function paint(element: HTMLElement, theme: 'light' | 'dark', colors: ChartColors): void {
  ensureTokens()
  element.classList.add('candl-ui')
  element.dataset.theme = theme
  element.style.setProperty('--cb-chart', colors.bg)
  element.style.setProperty('--cb-accent', colors.accent)
  if (colors.accent.toLowerCase() === ACCENT) delete element.dataset.accent
  else element.dataset.accent = ''
}

/** An icon on the 24 px grid, drawn in one-pixel lines. */
export const svg = (paths: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`
