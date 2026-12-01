import type { DrawingLayer } from '../drawings/drawing-layer'
import { scopedStorageKey } from '../drawings/storage-key'
import { workspaceStorage } from '../core/storage'
import type { IndicatorLayer } from '../indicators/indicator-layer'
import { PaneDividerLayer } from '../panes/pane-divider-layer'
import type { ChartSurface } from '../surface/chart-surface'
import type { CandleLayer } from '../surface/layers/candle-layer'
import type { CrosshairLayer } from '../surface/layers/crosshair-layer'
import type { LegendParts } from './options'
import type { ChartStyles, ChartStylesInput } from './styles'
import type { Period, SymbolInfo } from './types'

/** Saved drawings an exportDrawings() string or the store holds: anything else is left out of a count. */
export function drawingsIn(value: unknown): unknown[] {
  return Array.isArray(value)
    ? value.filter((item) => typeof item === 'object' && item !== null && typeof (item as { id?: unknown }).id === 'string' && typeof (item as { kind?: unknown }).kind === 'string')
    : []
}

/**
 * Puts a chart's layers on its surface, back to front, and has each ask the
 * surface for a repaint. (The drawings go at z 30 when they load.)
 */
export function wireLayers(surface: ChartSurface, candles: CandleLayer, indicators: IndicatorLayer, crosshair: CrosshairLayer, drawings: () => DrawingLayer | null): void {
  candles.onNeedsPaint(() => surface.invalidate())
  candles.onTimesChange((times) => surface.setTimes(times))
  // The indicator layer lays out the panes; the price chart goes where it says.
  surface.setMainRegion((contentHeight) => {
    const layout = indicators.layout(contentHeight)
    return { top: layout.mainTop, height: layout.mainHeight }
  })
  surface.setPaneScaleProvider((y) => indicators.paneScaleAt(y))
  // Indicators that recolor the candles.
  candles.setBarColors((index) => indicators.barColor(index))
  // Under the candles: the tints some indicators put behind the bars.
  surface.registerLayer({ render: (ctx, frame) => indicators.renderBackground(ctx, frame) }, { z: 5 })
  surface.registerLayer(candles, { z: 10 })
  surface.registerLayer(indicators, { z: 20 })
  // An open-ended drawing (a path, a polyline) finishes on a double-click.
  surface.onPlotDoubleClick(() => void drawings()?.finishDraft())
  // The indicators' value tags keep clear of the last-price tag (drawn first).
  indicators.setPriceTagBand(() => candles.axisTagBand())
  surface.registerLayer(new PaneDividerLayer(indicators), { z: 38 })
  // On top of everything, and never in the way: the crosshair and the legend.
  // It draws on the overlay canvas, so a pointer move repaints it alone.
  crosshair.onNeedsPaint(() => surface.invalidateOverlay())
  surface.registerLayer(crosshair, { z: 40, overlay: true })
}

const PERIOD_UNITS: Record<string, string> = { second: 's', minute: 'm', hour: 'H', day: 'D', week: 'W', month: 'M', year: 'Y' }

/** What the legend's title and the watermark write for a symbol and period: its name (or ticker), its period and where it trades. */
export function titlesOf(symbol: SymbolInfo | null, period: Period | null): {
  legend: { symbol: string; period: string; exchange: string }
  watermark: { symbol: string; interval: string; description: string; exchange: string }
} {
  const interval = period ? `${period.span}${PERIOD_UNITS[period.type] ?? ''}` : ''
  const name = typeof symbol?.name === 'string' ? symbol.name : ''
  const exchange = typeof symbol?.exchange === 'string' ? symbol.exchange : ''
  const market = exchange || (typeof symbol?.market === 'string' ? symbol.market : '')
  return {
    legend: { symbol: name || symbol?.ticker || '', period: interval, exchange: market },
    watermark: { symbol: symbol?.ticker ?? '', interval, description: name, exchange },
  }
}

/** The legend parts a styles object's candle.tooltip turns on or off. */
export function legendPartsOf(tooltip: NonNullable<NonNullable<ChartStylesInput['candle']>['tooltip']>): Partial<LegendParts> {
  const parts: Partial<LegendParts> = {}
  if (tooltip.showRule === 'always' || tooltip.showRule === 'none') parts.show = tooltip.showRule === 'always'
  if (typeof tooltip.title?.show === 'boolean') parts.symbol = parts.period = parts.exchange = tooltip.title.show
  if (typeof tooltip.values?.show === 'boolean') parts.open = parts.high = parts.low = parts.close = tooltip.values.show
  if (typeof tooltip.change?.show === 'boolean') parts.change = tooltip.change.show
  if (typeof tooltip.volume?.show === 'boolean') parts.volume = tooltip.volume.show
  return parts
}

/** The legend's parts as getStyles writes them, under candle.tooltip. */
export function tooltipOf(legend: LegendParts): ChartStyles['candle']['tooltip'] {
  return {
    showRule: legend.show ? 'always' : 'none',
    title: { show: legend.symbol || legend.period || legend.exchange },
    values: { show: legend.open || legend.high || legend.low || legend.close },
    change: { show: legend.change },
    volume: { show: legend.volume },
  }
}

/** A symbol's saved drawings, as the store has them. */
export function storedDrawingsOf(ticker: string): unknown {
  try {
    return JSON.parse(workspaceStorage.getItem(scopedStorageKey(ticker)) ?? '[]')
  } catch {
    return []
  }
}

export function sessionOf(symbol: SymbolInfo): [zone: string | null, start: number] {
  const zone = typeof symbol.timezone === 'string' ? symbol.timezone : ''
  if (!zone) return [null, 0]
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone })
  } catch {
    return [null, 0]
  }
  const open = /^([01]\d|2[0-3]):?([0-5]\d)-/.exec(typeof symbol.session === 'string' ? symbol.session.trim() : '')
  return [zone, open ? (Number(open[1]) * 60 + Number(open[2])) * 60_000 : 0]
}
