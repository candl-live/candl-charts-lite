// The price scale: its fit to the bars and its modes (log, percent, invert, Auto, ratio lock).
import type { SavedPriceScale } from '../../chart/price-scale-state'
import { PriceScale, type PriceMode } from '../../chart/scales'
import type { ChartSurface, PriceScaleState } from './index'

export function buildPriceScale(surface: ChartSurface, plotTop: number, plotHeight: number): PriceScale {
  // Union the extents every layer reports for the visible window (candles
  // drive this), with the chart settings' margins above and below.
  const n = surface.ts.count
  const from = Math.max(0, Math.floor(surface.ts.view.start))
  const to = Math.min(Math.max(0, n - 1), Math.ceil(surface.ts.view.end))
  let min = Infinity
  let max = -Infinity
  for (const e of surface.layers) {
    // Scale price chart only: indicators on the price chart don't stretch it.
    if (surface.mainSeriesOnly && e.layer.overlayExtents) continue
    const ext = e.layer.priceExtents?.(from, to)
    if (!ext) continue
    if (ext.min < min) min = ext.min
    if (ext.max > max) max = ext.max
  }
  if (!isFinite(min) || !isFinite(max) || max <= min) {
    min = 0
    max = 1
  }
  const log = surface.priceMode === 'log'
  // Auto unticked: the range held, stretched and moved by hand from there.
  if (surface.priceFrozen && (!log || surface.priceFrozen.min > 0)) {
    const frozen = surface.priceFrozen
    if (log) {
      const lo = Math.log(frozen.min)
      const hi = Math.log(frozen.max)
      const mid = (lo + hi) / 2 + surface.priceOffset * (hi - lo)
      const half = ((hi - lo) / 2) * surface.priceZoom
      return new PriceScale(plotTop, plotHeight, Math.exp(mid - half), Math.exp(mid + half), true, surface.priceInverted)
    }
    const mid = (frozen.min + frozen.max) / 2 + surface.priceOffset * (frozen.max - frozen.min)
    const half = ((frozen.max - frozen.min) / 2) * surface.priceZoom
    return new PriceScale(plotTop, plotHeight, mid - half, mid + half, false, surface.priceInverted)
  }
  // Lock price to bar ratio: the height spans as many price units per bar
  // as when it was locked, around the price held at the middle.
  if (surface.lockRatio !== null && !log && plotHeight > 0) {
    const spacing = surface.ts.barSpacing()
    if (spacing > 0) {
      const span = (surface.lockRatio * plotHeight) / spacing
      if (surface.lockMid === null) surface.lockMid = (min + max) / 2
      // A drag moves the bars with the pointer: the pan counts in the stretch, which the lock leaves to the time axis.
      const mid = surface.lockMid + (surface.priceOffset / surface.priceZoom) * span
      return new PriceScale(plotTop, plotHeight, mid - span / 2, mid + span / 2, false, surface.priceInverted)
    }
  }
  // The margins above and below the bars, in shares of the chart's height.
  const top = surface.chartSettings.marginTop / 100
  const bottom = surface.chartSettings.marginBottom / 100
  const fill = Math.max(0.1, 1 - top - bottom)
  if (log && min > 0) {
    let logMin = Math.log(min)
    let logMax = Math.log(max)
    const span = (logMax - logMin) / fill
    logMin -= span * bottom
    logMax += span * top
    // The fit floor is a final (already padded) band — union it after
    // padding so re-fitting reproduces it exactly. See the linear branch.
    if (surface.priceFitFloor !== null && surface.priceFitFloor.min > 0) {
      logMin = Math.min(logMin, Math.log(surface.priceFitFloor.min))
      logMax = Math.max(logMax, Math.log(surface.priceFitFloor.max))
    }
    const mid = (logMin + logMax) / 2 + surface.priceOffset * (logMax - logMin)
    const half = ((logMax - logMin) / 2) * surface.priceZoom
    return new PriceScale(plotTop, plotHeight, Math.exp(mid - half), Math.exp(mid + half), true, surface.priceInverted)
  }
  const span = (max - min) / fill
  min -= span * bottom
  max += span * top
  // A series cut short at its end: never fit tighter than the band visible
  // at the moment of the cut. The floor is a final (already padded) band, so
  // it must be unioned after padding: setting it then changes nothing, while
  // new extremes among the bars that follow still expand the scale naturally.
  if (surface.priceFitFloor !== null) {
    min = Math.min(min, surface.priceFitFloor.min)
    max = Math.max(max, surface.priceFitFloor.max)
  }
  // manual vertical zoom/pan around the mid
  const mid = (min + max) / 2 + surface.priceOffset * (max - min)
  const half = ((max - min) / 2) * surface.priceZoom
  return new PriceScale(plotTop, plotHeight, mid - half, mid + half, false, surface.priceInverted)
}

export function emitScaleMode(surface: ChartSurface): void {
  const saved = surface.savedPriceScale()
  for (const listener of surface.scaleModeListeners) listener(saved)
}

export function savedPriceScale(surface: ChartSurface): SavedPriceScale {
  return {
    ...(surface.priceMode !== 'regular' ? { mode: surface.priceMode } : {}),
    ...(surface.priceInverted ? { inverted: true } : {}),
    ...(surface.priceFrozen ? { frozen: { ...surface.priceFrozen } } : {}),
    ...(surface.lockRatio !== null ? { lockRatio: surface.lockRatio } : {}),
    ...(surface.mainSeriesOnly ? { mainOnly: true } : {}),
  }
}

export function restorePriceScale(surface: ChartSurface, saved: SavedPriceScale | undefined): void {
  surface.priceMode = saved?.mode ?? 'regular'
  surface.priceInverted = saved?.inverted === true
  surface.lockRatio = typeof saved?.lockRatio === 'number' && saved.lockRatio > 0 ? saved.lockRatio : null
  surface.lockMid = null
  surface.priceFrozen = surface.lockRatio === null && saved?.frozen && saved.frozen.max > saved.frozen.min ? { ...saved.frozen } : null
  surface.mainSeriesOnly = saved?.mainOnly === true
  surface.invalidateGeometry()
}

export function setPriceMode(surface: ChartSurface, mode: PriceMode): void {
  if (surface.priceMode === mode) return
  surface.priceMode = mode
  // A held range in prices means nothing on a log scale, and the other way round.
  if (mode === 'log' && surface.priceFrozen && surface.priceFrozen.min <= 0) surface.priceFrozen = null
  // Nor does a price-to-bar ratio: a log scale can't be locked.
  if (mode === 'log') {
    surface.lockRatio = null
    surface.lockMid = null
  }
  surface.invalidateGeometry()
  surface.emitScaleMode()
}

export function setPriceLog(surface: ChartSurface, on: boolean): void {
  if ((surface.priceMode === 'log') === on) return
  surface.setPriceMode(on ? 'log' : 'regular')
}

export function setPriceInverted(surface: ChartSurface, on: boolean): void {
  if (surface.priceInverted === on) return
  surface.priceInverted = on
  surface.invalidateGeometry()
  surface.emitScaleMode()
}

export function setPriceAuto(surface: ChartSurface, on: boolean): void {
  if (on) {
    surface.priceFrozen = null
    surface.lockRatio = null
    surface.lockMid = null
    surface.priceZoom = 1
    surface.priceOffset = 0
  } else {
    if (surface.priceFrozen) return
    surface.holdPriceRange()
  }
  surface.invalidateGeometry()
  surface.emitScaleMode()
}

export function holdPriceRange(surface: ChartSurface): void {
  surface.priceFrozen = { min: Math.min(surface.priceLo, surface.priceHi), max: Math.max(surface.priceLo, surface.priceHi) }
  surface.lockRatio = null
  surface.lockMid = null
  surface.priceZoom = 1
  surface.priceOffset = 0
}

export function setLockRatio(surface: ChartSurface, on: boolean): void {
  if (on === (surface.lockRatio !== null)) return
  if (on) {
    const ratio = surface.currentPriceToBarRatio()
    const scale = surface.lastPriceScale
    if (ratio === null || !scale) return
    surface.lockRatio = ratio
    surface.lockMid = (scale.min + scale.max) / 2
    surface.priceFrozen = null
    surface.priceZoom = 1
    surface.priceOffset = 0
  } else surface.holdPriceRange()
  surface.invalidateGeometry()
  surface.emitScaleMode()
}

export function currentPriceToBarRatio(surface: ChartSurface): number | null {
  const scale = surface.lastPriceScale
  const spacing = surface.ts.barSpacing()
  if (!scale || !(scale.height > 0) || !(spacing > 0) || surface.priceMode === 'log') return surface.lockRatio
  return ((scale.max - scale.min) / scale.height) * spacing
}

export function setMainSeriesOnly(surface: ChartSurface, on: boolean): void {
  if (surface.mainSeriesOnly === on) return
  surface.mainSeriesOnly = on
  surface.invalidateGeometry()
  surface.emitScaleMode()
}

export function releasePriceRange(surface: ChartSurface): void {
  if (!surface.priceFrozen && surface.lockRatio === null) return
  surface.priceFrozen = null
  surface.lockRatio = null
  surface.lockMid = null
  surface.priceZoom = 1
  surface.priceOffset = 0
  surface.invalidateGeometry()
  surface.emitScaleMode()
}

export function isPriceAuto(surface: ChartSurface): boolean {
  return !surface.priceFrozen && surface.lockRatio === null && Math.abs(surface.priceZoom - 1) < 1e-6 && Math.abs(surface.priceOffset) < 1e-6
}

export function getPriceScaleState(surface: ChartSurface): PriceScaleState {
  return {
    auto: surface.isPriceAuto(),
    mode: surface.priceMode,
    percent: surface.priceMode === 'percent',
    log: surface.priceMode === 'log',
    inverted: surface.priceInverted,
    lockRatio: surface.lockRatio,
    ratio: surface.currentPriceToBarRatio(),
    mainOnly: surface.mainSeriesOnly,
  }
}

export function setPricePercent(surface: ChartSurface, on: boolean): void {
  if ((surface.priceMode === 'percent') === on) return
  surface.setPriceMode(on ? 'percent' : 'regular')
}

export function resetPriceScale(surface: ChartSurface): void {
  surface.resetScale('price')
  surface.invalidateGeometry()
}

export function priceAtY(surface: ChartSurface, y: number): number | null {
  const contentHeight = surface.computeContentHeight()
  const main = surface.computeMainRegion(contentHeight)
  if (main.height <= 0 || y < main.top || y > main.top + main.height || surface.priceHi <= surface.priceLo || !surface.lastPriceScale) return null
  return surface.lastPriceScale.yToPrice(y)
}
