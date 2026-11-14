// Time-axis zoom limits and wheel handling, shared by every zoom gesture
// (wheel, pinch, time-axis drag) and by ChartSurface.clampView, which applies
// the same cap to views set any other way (fit, sync, timeframe change).

/** Fewest bars a view can show. */
export const MIN_VISIBLE_BARS = 8
/** Most bars a view can show, however wide the chart: room for the 3M and
 *  6M ranges, about 2,200 hourly and two-hourly bars. */
export const MAX_VISIBLE_BARS = 2500
/** Narrowest a bar can get when zooming out (CSS px): a narrow chart stops sooner. */
export const MIN_BAR_SPACING = 0.5
/** Past the newest bar, the view can show this many empty slots when zoomed right out. */
const ZOOM_OUT_SLACK = 60

/** Zoom per pixel of wheel delta: one mouse-wheel notch (100px) zooms about 8.5%. */
const WHEEL_ZOOM_PER_PX = 0.00085
/** A pinch on a trackpad arrives as a ctrl+wheel with small deltas; scale it up to feel like the pinch. */
const PINCH_WHEEL_BOOST = 4
/** One wheel event moves at most this much (px), so a fast flick or a coarse wheel can't jump the view. */
const MAX_WHEEL_PX = 100
const LINE_PX = 16

/** A sideways wheel or two-finger swipe moves the chart this share of the
 *  distance: just under 1:1, so a trackpad flick with momentum doesn't carry
 *  the chart too far, without the chart lagging the fingers. */
export const WHEEL_PAN_RATE = 0.9

/** The most bars a plot `plotWidth` px wide may show. */
export function maxVisibleBars(plotWidth: number): number {
  if (!(plotWidth > 0)) return MAX_VISIBLE_BARS
  return Math.max(MIN_VISIBLE_BARS, Math.min(MAX_VISIBLE_BARS, Math.floor(plotWidth / MIN_BAR_SPACING)))
}

/** `range` held within the zoom limits for a plot `plotWidth` px wide holding `count` bars. */
export function clampRange(range: number, count: number, plotWidth: number): number {
  const max = Math.min((count || 5000) + ZOOM_OUT_SLACK, maxVisibleBars(plotWidth))
  return Math.max(MIN_VISIBLE_BARS, Math.min(max, range))
}

/** A view `range` bars wide whose right edge stays at `end`. Every zoom
 *  gesture anchors here, so the newest bars stay in place. */
export function rightAnchoredView(end: number, range: number): { start: number; end: number } {
  return { start: end - range, end }
}

/** A view `range` bars wide that keeps bar `index` (fractional) at the same
 *  share `at` (0 left edge, 1 right edge) of the plot: Cmd+wheel's zoom around the pointer. */
export function pointAnchoredView(index: number, at: number, range: number): { start: number; end: number } {
  const start = index - Math.max(0, Math.min(1, at)) * range
  return { start, end: start + range }
}

/** A view `range` bars wide from the first bar loaded, or ending at the latest
 *  with the right margin's empty bars after it (Alt+Shift+← and →). */
export function edgeView(edge: 'first' | 'last', count: number, range: number, marginRight: number): { start: number; end: number } {
  return edge === 'first' ? { start: 0, end: range } : rightAnchoredView(count + marginRight, range)
}

/** A wheel delta in CSS px, whatever unit the browser reported it in, capped per event. */
export function wheelPixels(delta: number, deltaMode: number, pagePx: number, boost = 1): number {
  const px = (deltaMode === 1 ? delta * LINE_PX : deltaMode === 2 ? delta * pagePx : delta) * boost
  return Math.max(-MAX_WHEEL_PX, Math.min(MAX_WHEEL_PX, px))
}

/** The range multiplier for a vertical wheel event: > 1 zooms out, < 1 zooms in, in proportion to the delta. */
export function wheelZoomFactor(e: Pick<WheelEvent, 'deltaY' | 'deltaMode' | 'ctrlKey'>, pagePx: number): number {
  return Math.exp(wheelPixels(e.deltaY, e.deltaMode, pagePx, e.ctrlKey ? PINCH_WHEEL_BOOST : 1) * WHEEL_ZOOM_PER_PX)
}
