// What a chart tells the usage counts (core/telemetry.ts, NOTICE), and nothing else of the chart:
// a market by its ticker (and provider), a built-in indicator by its name, anything a page made
// itself by no name at all. Its own chunk (track.ts fetches it).
import { telemetryFor, type TelemetryEvent, type TelemetryOption } from '../core/telemetry'
import { isBuiltinIndicator } from './indicators'
import type { SymbolInfo } from './types'

declare const __CANDL_CHARTS_VERSION__: string | undefined
const PACKAGE = 'candl-charts-lite'

/** A market as it is counted: `<provider>:<ticker>` when an adapter's provider gave it, else the ticker alone. */
export function marketLabel(symbol: SymbolInfo): string {
  const ticker = typeof symbol?.ticker === 'string' ? symbol.ticker.trim() : ''
  if (ticker === '') return ''
  return typeof symbol.provider === 'string' && symbol.provider !== '' ? `${symbol.provider}:${ticker}` : ticker
}

/** An indicator as it is counted: a built-in by its name, a saved script as 'script', one a page defined as 'custom' (never its name). */
export function indicatorLabel(id: string): string {
  return isBuiltinIndicator(id) ? id : id.startsWith('script:') ? 'script' : 'custom'
}

/** Counts one `name` for this page's next send: a market once a page, however many charts show it. */
export function count(name: TelemetryEvent, what: unknown, option: TelemetryOption): void {
  const telemetry = telemetryFor(PACKAGE, typeof __CANDL_CHARTS_VERSION__ === 'string' ? __CANDL_CHARTS_VERSION__ : '0.0.0')
  if (name === 'symbol_set') telemetry.trackOnce(name, marketLabel(what as SymbolInfo), option)
  else telemetry.track(name, name === 'indicator_add' ? indicatorLabel(String(what)) : String(what ?? ''), option)
}
