import { DrawingLayer } from '../drawings/drawing-layer'
import type { ChartSettings } from '../chart/themes'
import type { IndicatorLayer } from '../indicators/indicator-layer'
import type { ChartSurface } from '../surface/chart-surface'
import type { CandleLayer } from '../surface/layers/candle-layer'
import type { ChartDrawing } from './drawings'

/** What a chart's drawing layer is made from: the chart's parts and what it is set to now. */
export interface DrawingLayerDeps {
  surface: ChartSurface
  candles: CandleLayer
  indicators: IndicatorLayer
  settings: ChartSettings
  precision: number
  /** The bar length in ms, when the period is set. */
  intervalMs: number | null
  ticker: string | undefined
  magnet: 'off' | 'weak' | 'strong' | undefined
  /** A drawing was placed and the tool went back by itself. */
  toolChanged(): void
  /** A drawing was placed with a tool (not copied, pasted or brought back). */
  placed?(kind: string): void
  /** The drawings changed. */
  changed(): void
  /** A drawing was selected or let go. */
  selected(): void
  cleanups: Array<() => void>
}

/** The drawing layer for a chart, on its surface and set as the chart is now. */
export function makeDrawingLayer(deps: DrawingLayerDeps): DrawingLayer {
  const { surface, candles, indicators } = deps
  const drawings = new DrawingLayer({
    getCandles: () => candles.data,
    intervalMs: 60_000,
    onToolAutoReset: () => deps.toolChanged(),
    onDrawingPlaced: (kind) => deps.placed?.(kind),
    paneAt: (y) => indicators.paneAt(y),
    // Drawings go on the indicator panes too, against each pane's own scale.
    paneRegions: () => indicators.paneRegions(),
    // Over an indicator's plot, the pointer says it can be picked.
    hoverTarget: (x, y) => indicators.hover(x, y),
  })
  // The chart's own crosshair and legend draw at rest; the drawing layer's crosshair shows where a point lands while a tool is armed.
  drawings.setCrosshairSuppressed(true)
  drawings.setMagnet(deps.magnet === 'weak' || deps.magnet === 'strong', deps.magnet === 'strong' ? 3 : 1)
  drawings.onNeedsPaint(() => surface.invalidate())
  deps.cleanups.push(drawings.onChange(() => deps.changed()), drawings.onSelection(() => deps.selected()))
  surface.registerLayer(drawings, { z: 30 })
  drawings.setChartSettings(deps.settings)
  drawings.setTimeClock(surface.timeStyle().clock)
  drawings.setPrecision(deps.precision)
  if (deps.intervalMs) drawings.setCurrentIntervalMs(deps.intervalMs)
  if (deps.ticker !== undefined) drawings.setStorageScope(deps.ticker)
  return drawings
}

/** The drawings on a layer, as getDrawings lists them. */
export function listedDrawings(layer: DrawingLayer): ChartDrawing[] {
  return layer.listDrawings().map((drawing) => ({
    id: drawing.id, type: drawing.kind, name: drawing.name ?? '', visible: drawing.hidden !== true, locked: drawing.locked === true,
  }))
}
