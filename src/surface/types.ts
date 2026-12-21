/**
 * Sibling-layer architecture — shared contracts.
 *
 * A `ChartSurface` (the base) owns the canvas, the coordinate space (time +
 * price scales, viewport, pan/zoom) and pointer dispatch. Feature layers —
 * candles, trading, crosshair — register on it as PEERS via
 * `registerLayer` and never depend on one another. Each frame the base hands
 * every layer a live `SurfaceFrame` of converters; layers must not cache it.
 */
import type { ChartColors, ChartSettings } from '../chart/themes'
import type { PriceMode, PriceScale, TimeScaleView, TimeStyle } from '../chart/scales'
import type { ZoneClock } from '../chart/timezones'

/** Live per-frame geometry + converters. Valid only for the current frame. */
export interface SurfaceFrame {
  /** The chart settings this frame was drawn with. */
  settings: ChartSettings
  /** How times are written on this chart: its zone, clock and date format. */
  time: TimeStyle
  /** The exchange's clock, where its days (sessions) begin; unset: UTC's. */
  sessionClock?: ZoneClock
  /** Full canvas size (CSS px). */
  width: number
  height: number
  /** Plot area (excludes the right price axis / bottom time axis). */
  plotWidth: number
  /** Where the main price pane starts (indicator panes can sit above it). */
  plotTop: number
  /** Height of the main price pane. */
  plotHeight: number
  /** Full plot height including indicator panes, excluding the time axis. */
  contentHeight: number
  priceToY(price: number): number
  yToPrice(y: number): number
  timeToX(time: number): number
  xToTime(x: number): number
  /** Read-only view of the base-owned time scale — layers can map, never mutate. */
  ts: TimeScaleView
  priceScale: PriceScale
  colors: ChartColors
  /** The percent axis's base price (the first visible bar's close); null or
   *  absent while the axis shows prices. Tags show their price as a change from it. */
  percentBaseline?: number | null
  /** How the price axis reads: with a base price, as a percent change or an index from 100. */
  priceMode?: PriceMode
  /** How much of the plot's left edge a floating sidebar covers (CSS px); 0 or absent: none. */
  coveredLeft?: number
}

/** An indicator pane's own value scale, adjusted by hand as the price
 *  chart's is: zoom stretches it about its middle, offset shifts it (in
 *  heights of the pane), and reset goes back to fitting the data. */
export interface PaneScaleHandle {
  zoom(): number
  offset(): number
  /** Fitting the data (never stretched or shifted). */
  isAuto(): boolean
  /** The pane's height in pixels. */
  height(): number
  setZoom(zoom: number): void
  setOffset(offset: number): void
  reset(): void
}

/** The price chart's rows within the content height. */
export interface MainRegion {
  top: number
  height: number
}

/** Visible price band a layer contributes to the shared vertical auto-fit. */
export interface PriceExtents {
  min: number
  max: number
}

/**
 * A feature layer on the surface. Only `render` is required; the input hooks are
 * dispatched by the base with z-order first-refusal (topmost layer wins a press).
 */
export interface Layer {
  render(ctx: CanvasRenderingContext2D, frame: SurfaceFrame): void
  /**
   * Contribute price extents so the base can auto-fit the vertical scale, given
   * the visible bar-index window [from, to]. The candle layer drives this;
   * layers that merely annotate return null.
   */
  priceExtents?(from: number, to: number): PriceExtents | null
  /** Its extents are indicators' on the price chart, not the series: Scale
   *  price chart only leaves them out of the fit. */
  readonly overlayExtents?: boolean
  /** Return a CSS cursor to claim this position, or null to fall through. */
  hover?(x: number, y: number): string | null
  /** Return true to consume the press (the base then routes move/up here, not pan).
   *  `modKey`: ⌘ on a Mac, Ctrl elsewhere (either is taken). */
  pointerDown?(x: number, y: number, pointerType?: string, shiftKey?: boolean, modKey?: boolean): boolean
  pointerMove?(x: number, y: number): void
  /** Complete the gesture at the pointer's final canvas-local coordinates. */
  pointerUp?(x: number, y: number): void
  /**
   * A press no layer took (so the chart would have panned) came up where it
   * went down: a click. Return true to take it (the drawing layer picks a
   * drawing by its shading this way, which a drag doesn't grab).
   */
  tap?(x: number, y: number): boolean
  /**
   * The gesture was cancelled (browser pointercancel, Escape, a pinch began).
   * Reset ALL gesture state WITHOUT emitting anything — a cancelled gesture
   * must never produce an executable intent.
   */
  pointerCancel?(): void
  /**
   * A system interruption ended the gesture (browser pointercancel, lost
   * capture, pinch takeover) rather than an explicit user cancel. Layers whose
   * gestures are safe to complete may commit the in-progress state instead of
   * discarding it. When absent, the controller falls back to pointerCancel.
   */
  pointerInterrupted?(): void
  /** Invalidate any cached actionable geometry before the next paint. */
  invalidateInteractions?(): void
  leave?(): void
  destroy?(): void
  /**
   * Baseline price for the percent axis mode: the close of bar `first`, the
   * first one on screen. The surface asks each layer and uses the first
   * non-null answer.
   */
  percentBaseline?(first: number): number | null
  /**
   * The span (canvas y, top and bottom) of a tag this layer drew on the price
   * axis in the last frame that must stay readable (the live price and its bar
   * countdown): the axis's own controls move out of its way.
   */
  axisTagBand?(): { top: number; bottom: number } | null
  /** More tags on the price axis (indicators' last values): its labels give way to these too. */
  axisTagBands?(): ReadonlyArray<{ top: number; bottom: number }>
}

export interface RegisterOptions {
  /** Paint + input priority. Higher = on top / first refusal. */
  z: number
  /** Draws on the overlay canvas, over every other layer: it follows the pointer, and repaints without the rest (needs the highest z). */
  overlay?: boolean
}
