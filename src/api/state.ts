import type { Chart } from './chart'
import type { VisibleRange } from './events'
import type { IndicatorPane } from './indicators'
import type { CrosshairParts, LegendParts } from './options'
import type { ChartStyles } from './styles'
import type { ChartTheme, Period, SymbolInfo } from './types'

/** One indicator as a saved chart keeps it. */
export interface SavedIndicator {
  name: string
  params: Record<string, number>
  pane: IndicatorPane
  visible: boolean
  /** Line colours by line name, where they were changed. */
  colors?: Record<string, string>
}

/**
 * Everything about a chart that a page would want back next time: what it
 * shows, how it looks, its indicators, this symbol's drawings and the time
 * window. Plain JSON: keep it wherever you like and give it to setState.
 */
export interface ChartState {
  version: 1
  symbol: SymbolInfo | null
  period: Period | null
  theme: ChartTheme
  styles: ChartStyles
  legend: LegendParts
  crosshair: CrosshairParts
  indicators: SavedIndicator[]
  /** This symbol's drawings, as exportDrawings gives them. */
  drawings: unknown[]
  /** The time window shown; null before any bars loaded. */
  visibleRange: VisibleRange | null
}

/** Which parts setState puts back; each is true unless set to false. */
export interface SetStateOptions {
  symbol?: boolean
  period?: boolean
  look?: boolean
  indicators?: boolean
  drawings?: boolean
  visibleRange?: boolean
}

const STATE_VERSION = 1

export function stateOf(chart: Chart): ChartState {
  let drawings: unknown[] = []
  try {
    const parsed: unknown = JSON.parse(chart.exportDrawings())
    if (Array.isArray(parsed)) drawings = parsed
  } catch {
    // Nothing readable saved: no drawings.
  }
  return {
    version: STATE_VERSION,
    symbol: chart.getSymbol(),
    period: chart.getPeriod(),
    theme: chart.getTheme(),
    styles: chart.getStyles(),
    legend: chart.getLegend(),
    crosshair: chart.getCrosshair(),
    indicators: chart.getIndicators().map(({ name, params, pane, visible, colors }) => ({
      name, params, pane, visible, ...(colors && Object.keys(colors).length > 0 ? { colors } : {}),
    })),
    drawings,
    visibleRange: chart.getVisibleRange(),
  }
}

// The same market: the same ticker from the same provider (two providers can list one ticker).
const sameSymbol = (a: SymbolInfo | null, b: SymbolInfo | null): boolean => a?.ticker === b?.ticker && a?.provider === b?.provider && a?.nativeId === b?.nativeId
const samePeriod = (a: Period | null, b: Period | null): boolean => a?.span === b?.span && a?.type === b?.type

/**
 * Put a saved state back on the chart. The symbol and period load their bars
 * through the chart's data loader as usual, and the time window is restored
 * once they have. An indicator that no longer exists (a custom one not created
 * on this page) is left out with a warning.
 */
export function applyState(chart: Chart, state: ChartState, options: SetStateOptions = {}): void {
  if (typeof state !== 'object' || state === null || !Array.isArray(state.indicators) || !Array.isArray(state.drawings)) {
    throw new TypeError('setState needs what getState gave')
  }
  if (state.version !== STATE_VERSION) throw new TypeError(`setState: this state is version ${String(state.version)}; this chart reads version ${STATE_VERSION}`)
  const wants = (part: keyof SetStateOptions): boolean => options[part] !== false

  const before = { symbol: chart.getSymbol(), period: chart.getPeriod() }
  if (wants('symbol') && state.symbol && !sameSymbol(state.symbol, before.symbol)) chart.setSymbol(state.symbol)
  if (wants('period') && state.period && !samePeriod(state.period, before.period)) chart.setPeriod(state.period)
  const reloads = !sameSymbol(chart.getSymbol(), before.symbol) || !samePeriod(chart.getPeriod(), before.period)

  if (wants('look')) {
    if (state.theme === 'light' || state.theme === 'dark') chart.setTheme(state.theme)
    if (state.styles && typeof state.styles === 'object') chart.setStyles(state.styles)
    if (state.legend && typeof state.legend === 'object') chart.setLegend(state.legend)
    if (state.crosshair && typeof state.crosshair === 'object') chart.setCrosshair(state.crosshair)
  }

  if (wants('indicators')) {
    for (const { id } of chart.getIndicators()) chart.removeIndicator(id)
    for (const saved of state.indicators) {
      if (typeof saved !== 'object' || saved === null || typeof saved.name !== 'string') continue
      const id = chart.createIndicator(saved.name, { params: saved.params, pane: saved.pane })
      if (id === null) continue
      if (saved.colors && typeof saved.colors === 'object') chart.updateIndicator(id, { colors: saved.colors })
      if (saved.visible === false) chart.setIndicatorVisible(id, false)
    }
  }

  if (wants('drawings')) chart.importDrawings(JSON.stringify(state.drawings))

  const range = state.visibleRange
  if (!wants('visibleRange') || !range || !(range.to > range.from)) return
  if (!reloads && chart.getDataList().length > 0) {
    chart.setVisibleRange(range)
    return
  }
  // The bars are on their way: the window goes back once the first of them are in.
  const off = chart.on('dataLoaded', ({ type }) => {
    if (type !== 'init') return
    off()
    if (!chart.isDisposed()) chart.setVisibleRange(range)
  })
}
