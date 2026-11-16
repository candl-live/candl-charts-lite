// The time axis's view: pan, zoom, scroll and fitting the bars.
import { MIN_VISIBLE_BARS, clampRange, edgeView, maxVisibleBars, rightAnchoredView } from '../zoom'
import { viewShiftFor } from '../view-shift'
import type { ChartSurface } from './index'

export function emitUserView(surface: ChartSurface): void {
  const { start, end } = surface.ts.view
  // Price-axis drags also land here; only a moved time window counts.
  if (start === surface.lastUserView.start && end === surface.lastUserView.end) return
  surface.lastUserView = { start, end }
  // Go to's mark is for the view it went to.
  if (surface.timeMark) {
    surface.timeMark = null
    surface.invalidate()
  }
  for (const listener of surface.userViewListeners) listener()
}

export function setVisibleTimeRange(surface: ChartSurface, from: number, to: number): void {
  if (surface.ts.count === 0 || !(to > from)) return
  surface.ts.view = { start: surface.ts.timeToIndex(from), end: surface.ts.timeToIndex(to) }
  surface.clampView()
  surface.lastUserView = { start: surface.ts.view.start, end: surface.ts.view.end }
  surface.invalidateGeometry()
}

export function scrollToTime(surface: ChartSurface, to: number): void {
  if (surface.ts.count === 0) return
  const width = surface.ts.view.end - surface.ts.view.start
  const end = surface.ts.timeToIndex(to)
  surface.ts.view = { start: end - width, end }
  surface.clampView()
  surface.lastUserView = { start: surface.ts.view.start, end: surface.ts.view.end }
  surface.invalidateGeometry()
}

export function setTimes(surface: ChartSurface, times: number[]): void {
  const prevCount = surface.ts.count
  const prevView = surface.ts.view
  const prevTimes = surface.timesArr
  // Anchored to realtime iff the view is pinned NEAR the leading edge — not
  // merely past it. After a series is cut short at its end the view can sit
  // hundreds of slots beyond the new tail; sliding on every appended bar
  // would make the chart wander until the bars caught up.
  const wasFollowing = surface.viewInitialised
    && prevView.end >= prevCount
    && prevView.end - prevCount <= 12

  surface.timesArr = times
  surface.ts.setTimes(times)

  if (!surface.viewInitialised && times.length > 0) {
    surface.restingFitPending = surface.width === 0
    const visible = Math.min(surface.restingBarCount(), times.length)
    surface.ts.view = { start: times.length - visible, end: times.length + surface.chartSettings.marginRight }
    surface.viewInitialised = true
  } else if (prevCount === 0 && times.length > 0) {
    // Every bar is new (another market or timeframe, loaded after the old bars
    // were cleared). The window was placed among the old ones: left there, it
    // could sit past the end of a shorter series and show its last few bars
    // only. It keeps its width and goes to the latest bars.
    const range = prevView.end - prevView.start
    const end = times.length + surface.chartSettings.marginRight
    surface.ts.view = { start: end - range, end }
    surface.clampView()
  } else {
    // slide the window by the bars added ahead or dropped from the front, and by the new-bar count when following — preserves range (zoom) exactly
    const { shift } = viewShiftFor(prevTimes, times, wasFollowing)
    if (shift !== 0) {
      surface.ts.view = { start: prevView.start + shift, end: prevView.end + shift }
    }
    surface.clampView()
  }
  surface.invalidateGeometry()
}

export function setVisibleRange(surface: ChartSurface, fromTime: number, toTime: number): void {
  const t = surface.timesArr
  if (t.length === 0) return
  const idxOf = (time: number): number => {
    if (time <= t[0]) return 0
    if (time >= t[t.length - 1]) return t.length - 1
    let lo = 0
    let hi = t.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (t[mid] < time) lo = mid + 1
      else hi = mid
    }
    return lo
  }
  const a = idxOf(Math.min(fromTime, toTime))
  const b = idxOf(Math.max(fromTime, toTime))
  surface.ts.view = { start: a, end: Math.max(a + 4, b) }
  surface.clampView()
  surface.invalidateGeometry()
}

export function clampView(surface: ChartSurface): void {
  const n = surface.ts.count
  if (n === 0) return
  // The gestures also bound zoom-out by the bar count (count + 60); that
  // bound isn't applied here, or a shrinking count (a series cut short) would force a
  // zoom jump. The width cap is, so no view (fit, sync, timeframe change)
  // shows more bars than the chart can draw; it keeps the right edge.
  const range = Math.max(MIN_VISIBLE_BARS, Math.min(maxVisibleBars(surface.ts.plotWidth), surface.ts.range))
  let start = range < surface.ts.range ? surface.ts.view.end - range : surface.ts.view.start
  // keep at least a few bars on screen
  start = Math.min(start, n - 4)
  start = Math.max(start, -range + 4)
  surface.ts.view = { start, end: start + range }
}

export function resetScale(surface: ChartSurface, target: 'price' | 'time' | 'all'): void {
  if (target === 'price' || target === 'all') {
    surface.priceZoom = 1
    surface.priceOffset = 0
    surface.priceFitFloor = null
    // Back to fitting the bars (Auto), as a reset of the price axis is.
    if (surface.priceFrozen || surface.lockRatio !== null) {
      surface.priceFrozen = null
      surface.lockRatio = null
      surface.lockMid = null
      surface.emitScaleMode()
    }
  }
  if ((target === 'time' || target === 'all') && surface.ts.count > 0) {
    const visible = Math.min(surface.restingBarCount(), surface.ts.count)
    surface.ts.view = { start: surface.ts.count - visible, end: surface.ts.count + surface.chartSettings.marginRight }
    surface.clampView()
  }
}

export function savedView(surface: ChartSurface): { bars: number; offset: number } | null {
  if (surface.ts.count === 0) return null
  const { start, end } = surface.ts.view
  return { bars: Math.round((end - start) * 100) / 100, offset: Math.round((end - surface.ts.count) * 100) / 100 }
}

export function restoreView(surface: ChartSurface, view: { bars: number; offset: number }): void {
  if (surface.ts.count === 0 || !(view.bars > 0) || !Number.isFinite(view.offset)) return
  surface.restingFitPending = false
  const end = surface.ts.count + view.offset
  surface.ts.view = { start: end - view.bars, end }
  surface.clampView()
  surface.invalidateGeometry()
}

export function setTimeViewStart(surface: ChartSurface, start: number): void {
  const range = surface.ts.range
  surface.ts.view = { start, end: start + range }
  surface.clampView()
  surface.invalidateGeometry()
}

export function zoomBy(surface: ChartSurface, factor: number): void {
  if (surface.ts.count === 0 || !(factor > 0)) return
  surface.ts.plotWidth = Math.max(1, surface.width - surface.axisWidth)
  surface.ts.view = rightAnchoredView(surface.ts.view.end, clampRange(surface.ts.range * factor, surface.ts.count, surface.ts.plotWidth))
  surface.clampView()
  surface.invalidateGeometry()
  surface.emitUserView()
}

export function panBy(surface: ChartSurface, fraction: number): void {
  if (surface.ts.count === 0) return
  const bars = Math.sign(fraction) * Math.max(1, Math.round(Math.abs(fraction) * surface.ts.range))
  surface.ts.view = { start: surface.ts.view.start + bars, end: surface.ts.view.end + bars }
  surface.clampView()
  surface.invalidateGeometry()
  surface.emitUserView()
}

export function centerOnTime(surface: ChartSurface, time: number): void {
  if (surface.ts.count === 0) return
  const range = surface.ts.range
  const middle = Math.floor(surface.ts.timeToIndex(time)) + 0.5
  surface.ts.view = { start: middle - range / 2, end: middle + range / 2 }
  surface.clampView()
  surface.invalidateGeometry()
  surface.emitUserView()
}

export function showWindow(surface: ChartSurface, from: number, to: number | null): void {
  if (surface.ts.count === 0) return
  surface.ts.plotWidth = Math.max(1, surface.width - surface.axisWidth)
  const start = Math.max(0, Math.floor(surface.ts.timeToIndex(from)))
  const end = to === null ? surface.ts.count + surface.chartSettings.marginRight : Math.floor(surface.ts.timeToIndex(to)) + 1
  surface.ts.view = { start, end: Math.max(start + MIN_VISIBLE_BARS, end) }
  surface.clampView()
  surface.invalidateGeometry()
  surface.emitUserView()
}

export function panBars(surface: ChartSurface, bars: number): void {
  if (surface.ts.count === 0 || bars === 0) return
  surface.ts.view = { start: surface.ts.view.start + bars, end: surface.ts.view.end + bars }
  surface.clampView()
  surface.invalidateGeometry()
  surface.emitUserView()
}

export function scrollToEdge(surface: ChartSurface, edge: 'first' | 'last'): void {
  if (surface.ts.count === 0) return
  surface.ts.plotWidth = Math.max(1, surface.width - surface.axisWidth)
  surface.ts.view = edgeView(edge, surface.ts.count, surface.ts.range, surface.chartSettings.marginRight)
  surface.clampView()
  surface.invalidateGeometry()
  surface.emitUserView()
}

export function resetView(surface: ChartSurface): void {
  surface.resetScale('all')
  surface.invalidateGeometry()
  surface.emitUserView()
}

export function nudgeView(surface: ChartSurface, bars: number): void {
  surface.ts.view = { start: surface.ts.view.start + bars, end: surface.ts.view.end + bars }
  surface.clampView()
  surface.invalidateGeometry()
}

export function restingBarCount(surface: ChartSurface): number {
  const plot = surface.width - surface.axisWidth
  return plot > 0 && plot < 500 ? Math.max(40, Math.round(plot / 6)) : 160
}

export function fitRecentBars(surface: ChartSurface, count: number): void {
  if (surface.ts.count === 0) return
  const visible = Math.min(surface.ts.count, Math.max(8, Math.floor(count)))
  surface.ts.view = { start: surface.ts.count - visible, end: surface.ts.count + surface.chartSettings.marginRight }
  surface.clampView()
  surface.invalidateGeometry()
}

export function getStats(surface: ChartSurface): { fps: number; visibleBars: number; totalBars: number } {
  // prune here too — otherwise the FPS stat freezes at its last-activity
  // value while the chart is idle (paint() is the only other pruner)
  const cutoff = performance.now() - 1000
  while (surface.paintTimes.length > 0 && surface.paintTimes[0] < cutoff) surface.paintTimes.shift()
  const total = surface.ts.count
  const from = Math.max(0, Math.floor(surface.ts.view.start))
  const to = Math.min(Math.max(0, total - 1), Math.ceil(surface.ts.view.end))
  return { fps: surface.paintTimes.length, visibleBars: total === 0 ? 0 : Math.max(0, to - from + 1), totalBars: total }
}
