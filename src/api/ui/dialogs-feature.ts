// The dialogs, each its own chunk fetched when first opened (this one is only the way to them).
import type { ChartChrome } from '../chrome'

function failed(chrome: ChartChrome, error: unknown): void {
  console.warn('[candl-charts] the dialogs chunk failed to load', error)
  chrome.host.events.emit('error', { phase: 'chunk', chunk: 'dialogs', error })
}

/** Chart settings: candles, the status line, scales and the canvas. */
export function openChartSettings(chrome: ChartChrome, tab?: 'symbol' | 'status' | 'scales' | 'canvas'): void {
  import('./chart-settings').then((dialog) => chrome.host.disposed() || dialog.openChartSettings(chrome, tab), (error: unknown) => failed(chrome, error))
}

/** An indicator's settings: its inputs, its lines, where it shows. */
export function openIndicatorSettings(chrome: ChartChrome, id: string): void {
  import('./indicator-settings').then((dialog) => chrome.host.disposed() || dialog.openIndicatorSettings(chrome, id), (error: unknown) => failed(chrome, error))
}

/** A drawing's settings: its style, its text, its points. */
export function openDrawingSettings(chrome: ChartChrome, id: string): void {
  import('./drawing-settings').then((dialog) => chrome.host.disposed() || dialog.openDrawingSettings(chrome, id), (error: unknown) => failed(chrome, error))
}

/** An indicator's code, read-only, with a Copy button (the legend row's { }). */
export function openIndicatorSource(chrome: ChartChrome, id: string): void {
  import('./indicator-source').then((dialog) => chrome.host.disposed() || dialog.openIndicatorSource(chrome, id), (error: unknown) => failed(chrome, error))
}
