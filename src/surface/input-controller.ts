import type { TimeScale } from '../chart/scales'
import type { Layer, PaneScaleHandle } from './types'
import { WHEEL_PAN_RATE, clampRange, pointAnchoredView, rightAnchoredView, wheelPixels, wheelZoomFactor } from './zoom'
import { IS_MAC } from '../core/platform'

/** The longest a double-click takes, first press to the second click's end (browsers allow about 500 ms). */
const DOUBLE_CLICK_MS = 800

interface PinchState {
  pointerIds: readonly [number, number]
  startDist: number
  startRange: number
  /** The view's right edge when the pinch began; it stays put. */
  end: number
}

interface LayerCapture {
  layer: Layer
  pointerId: number
}

type ScaleDragState =
  | {
    kind: 'time'
    pointerId: number
    startX: number
    startView: { start: number; end: number }
  }
  | {
    kind: 'price'
    pointerId: number
    startY: number
    startZoom: number
  }
  | {
    /** An indicator pane's own axis. */
    kind: 'pane'
    pointerId: number
    startY: number
    startZoom: number
    handle: PaneScaleHandle
  }


/** How far (px) a press may wander and still be a click. */
const TAP_SLOP = 4

export interface SurfaceInputHost {
  size(): { width: number; height: number }
  /** The price axis's width now (it widens for long prices). */
  priceAxisWidth(): number
  /** The price chart's rows (indicator panes can sit above and below it). */
  mainRegion(): { top: number; height: number }
  contentPlotHeight(): number
  timeScale(): TimeScale
  priceZoom(): number
  setPriceZoom(zoom: number): void
  priceOffset(): number
  setPriceOffset(offset: number): void
  isPriceAutoScale(): boolean
  /** Invert scale: a drag down moves the prices the other way. */
  isPriceInverted(): boolean
  /** The indicator pane at canvas `y`, for adjusting its own scale (null: none there). */
  paneScaleAt(y: number): PaneScaleHandle | null
  resetScale(target: 'price' | 'time' | 'all'): void
  /** A double-click on the chart itself (x, y in the canvas); one on an axis resets that axis. */
  plotDoubleClick(x: number, y: number): void
  priceLogControlHit(x: number, y: number): boolean
  setPriceLogControlHover(hover: boolean): void
  togglePriceLog(): void
  topmostLayers(): readonly Layer[]
  layers(): readonly Layer[]
  clampView(): void
  /** Retire actionable layer geometry synchronously, then schedule a paint. */
  invalidateGeometry(): void
  /** Schedule a visual-only paint; cached actionable geometry remains valid. */
  invalidate(): void
  /** Repaint only what follows the pointer (the crosshair and the legend). */
  invalidateOverlay(): void
}

/** Owns DOM input listeners and the pan/pinch/capture state for ChartSurface. */
export class SurfaceInputController {
  private capture: LayerCapture | null = null
  private scaleDrag: ScaleDragState | null = null
  private priceLogPointerId: number | null = null
  private panning = false
  private panPointerId: number | null = null
  private panStartX = 0
  private panStartY = 0
  private panStartView = { start: 0, end: 0 }
  private panStartPriceOffset = 0
  private panStartPriceZoom = 1
  private panPriceAdjustable = false
  /** A pan that started in an indicator pane whose scale was adjusted by hand: it moves that pane's values too. */
  private panPane: { handle: PaneScaleHandle; startOffset: number; startZoom: number } | null = null
  private pointers = new Map<number, { x: number; y: number }>()
  private pinch: PinchState | null = null
  private inside = false
  private lastCursor = ''
  private attached = false

  constructor(private readonly canvas: HTMLCanvasElement, private readonly host: SurfaceInputHost) {}

  attach(): void {
    if (this.attached) return
    this.attached = true
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false })
    this.canvas.addEventListener('pointerdown', this.onPointerDown)
    this.canvas.addEventListener('dblclick', this.onDoubleClick)
    this.canvas.addEventListener('contextmenu', this.onContextMenu)
    window.addEventListener('pointermove', this.onPointerMove)
    window.addEventListener('pointerup', this.onPointerUp)
    window.addEventListener('pointercancel', this.onPointerCancel)
    this.canvas.addEventListener('lostpointercapture', this.onLostPointerCapture)
    window.addEventListener('keydown', this.onKeyDown)
    this.canvas.addEventListener('pointerleave', this.onPointerLeave)
  }

  destroy(): void {
    if (this.attached) {
      this.canvas.removeEventListener('wheel', this.onWheel)
      this.canvas.removeEventListener('pointerdown', this.onPointerDown)
      this.canvas.removeEventListener('dblclick', this.onDoubleClick)
      this.canvas.removeEventListener('contextmenu', this.onContextMenu)
      window.removeEventListener('pointermove', this.onPointerMove)
      window.removeEventListener('pointerup', this.onPointerUp)
      window.removeEventListener('pointercancel', this.onPointerCancel)
      this.canvas.removeEventListener('lostpointercapture', this.onLostPointerCapture)
      window.removeEventListener('keydown', this.onKeyDown)
      this.canvas.removeEventListener('pointerleave', this.onPointerLeave)
      this.attached = false
    }
    const captured = this.clearPointerOwnership()
    captured?.pointerCancel?.()
    this.inside = false
  }

  releaseLayer(layer: Layer): void {
    if (this.capture?.layer === layer) {
      const pointerId = this.capture.pointerId
      this.capture = null
      this.pointers.delete(pointerId)
      this.releaseNativePointer(pointerId)
      layer.pointerCancel?.()
    }
  }

  /**
   * Clear every logical owner before releasing native capture or notifying a
   * layer. `releasePointerCapture()` may synchronously dispatch
   * `lostpointercapture`, and a layer callback may re-enter the controller.
   */
  private clearPointerOwnership(): Layer | null {
    const captured = this.capture?.layer ?? null
    const pointerIds = [...this.pointers.keys()]
    this.capture = null
    this.scaleDrag = null
    this.priceLogPointerId = null
    this.panning = false
    this.panPointerId = null
    this.panPriceAdjustable = false
    this.panPane = null
    this.pinch = null
    this.pointers.clear()
    this.host.setPriceLogControlHover(false)
    for (const pointerId of pointerIds) this.releaseNativePointer(pointerId)
    return captured
  }

  private captureNativePointer(pointerId: number): void {
    try {
      this.canvas.setPointerCapture?.(pointerId)
    } catch {
      // Window listeners still provide an owned-pointer fallback. Every move,
      // completion and cancellation remains gated by pointerId below.
    }
  }

  private releaseNativePointer(pointerId: number): void {
    try {
      this.canvas.releasePointerCapture?.(pointerId)
    } catch {
      // Capture may already have been released by the UA. Logical ownership is
      // always cleared first, so a failed native release cannot leave a gesture armed.
    }
  }

  private localXY(e: MouseEvent): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  private axisAt(x: number, y: number): 'time' | 'price' | 'pane' | null {
    const { width, height } = this.host.size()
    const plotWidth = Math.max(0, width - this.host.priceAxisWidth())
    const main = this.host.mainRegion()
    const contentPlotHeight = this.host.contentPlotHeight()
    if (x >= plotWidth && x <= width && y >= main.top && y < main.top + main.height) return 'price'
    // An indicator pane's own axis, beside it.
    if (x >= plotWidth && x <= width && y < contentPlotHeight && this.host.paneScaleAt(y)) return 'pane'
    if (y >= contentPlotHeight && y <= height && x >= 0 && x < plotWidth) return 'time'
    return null
  }

  /** Keeps the crosshair (and any other hover-driven layer state) in sync
   *  with the pointer while it's over the plot, even mid axis-drag — axis
   *  drags don't otherwise touch layer hover state at all, so without this
   *  the crosshair stays hidden for the whole gesture (see leave() calls in
   *  onPointerDown) and only reappears on a later, unrelated pointermove. */
  private syncCrosshairAt(x: number, y: number): void {
    if (this.axisAt(x, y)) {
      for (const layer of this.host.layers()) layer.leave?.()
      return
    }
    for (const layer of this.host.topmostLayers()) {
      if (layer.hover?.(x, y)) break
    }
  }

  private moveScaleDrag(x: number, y: number): void {
    const drag = this.scaleDrag
    if (!drag) return
    if (drag.kind === 'price') {
      const factor = Math.exp((y - drag.startY) / 180)
      this.host.setPriceZoom(drag.startZoom * factor)
    } else if (drag.kind === 'pane') {
      drag.handle.setZoom(drag.startZoom * Math.exp((y - drag.startY) / 180))
    } else {
      const ts = this.host.timeScale()
      const startRange = drag.startView.end - drag.startView.start
      const factor = Math.exp((x - drag.startX) / 180)
      const newRange = clampRange(startRange * factor, ts.count, ts.plotWidth)
      ts.view = rightAnchoredView(drag.startView.end, newRange)
      this.host.clampView()
    }
    this.host.invalidateGeometry()
  }

  private beginPan(pointerId: number, x: number, y: number): void {
    this.panning = true
    this.panPointerId = pointerId
    this.panStartX = x
    this.panStartY = y
    this.panStartView = { ...this.host.timeScale().view }
    this.panStartPriceOffset = this.host.priceOffset()
    this.panStartPriceZoom = this.host.priceZoom()
    // A vertical drag moves the scale of the region it started in, once that scale was adjusted by hand.
    const main = this.host.mainRegion()
    const inMain = y >= main.top && y <= main.top + main.height
    this.panPriceAdjustable = inMain && !this.host.isPriceAutoScale()
    const pane = inMain ? null : this.host.paneScaleAt(y)
    this.panPane = pane && !pane.isAuto() ? { handle: pane, startOffset: pane.offset(), startZoom: pane.zoom() } : null
    this.host.setPriceLogControlHover(false)
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault()
    const ts = this.host.timeScale()
    const plotWidth = Math.max(1, this.host.size().width - this.host.priceAxisWidth())
    ts.plotWidth = plotWidth
    // Over a price axis the wheel only compresses (down) or expands (up) that
    // axis's price scale, like dragging it; the time axis stays as it is.
    const { x, y } = this.localXY(e)
    const axis = this.axisAt(x, y)
    if (axis === 'price' || axis === 'pane') {
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX
      const factor = wheelZoomFactor({ deltaY: delta, deltaMode: e.deltaMode, ctrlKey: e.ctrlKey }, this.host.size().height)
      if (axis === 'price') this.host.setPriceZoom(this.host.priceZoom() * factor)
      else {
        const pane = this.host.paneScaleAt(y)
        pane?.setZoom(pane.zoom() * factor)
      }
      this.host.invalidateGeometry()
      return
    }
    // A sideways wheel or swipe scrolls, and so does Shift with the wheel.
    const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY)
    if (sideways || e.shiftKey) {
      const dxBars = ((wheelPixels(sideways ? e.deltaX : e.deltaY, e.deltaMode, plotWidth) * WHEEL_PAN_RATE) / plotWidth) * ts.range
      ts.view = { start: ts.view.start + dxBars, end: ts.view.end + dxBars }
      this.host.clampView()
      this.host.invalidateGeometry()
      return
    }
    // In proportion to the delta: a trackpad's stream of small deltas zooms smoothly, a wheel notch about 10%.
    const newRange = clampRange(ts.range * wheelZoomFactor(e, this.host.size().height), ts.count, plotWidth)
    // With Cmd (Ctrl elsewhere) it zooms around the pointer; alone it keeps the right edge.
    ts.view = (IS_MAC ? e.metaKey : e.ctrlKey)
      ? pointAnchoredView(ts.xToIndex(x), x / plotWidth, newRange)
      : rightAnchoredView(ts.view.end, newRange)
    this.host.clampView()
    this.host.invalidateGeometry()
  }

  private onContextMenu = (e: Event): void => e.preventDefault()

  /** When the last two primary presses on the chart were (event time stamps). */
  private recentPresses: number[] = []

  private onDoubleClick = (e: MouseEvent): void => {
    if (e.button !== 0) return
    // Both presses on the chart: a double-click whose first click picked a
    // menu item (which then closed, so the second landed here) isn't one, and
    // mustn't fold the panes away.
    const [first] = this.recentPresses
    if (this.recentPresses.length < 2 || first === undefined || e.timeStamp - first > DOUBLE_CLICK_MS) return
    const { x, y } = this.localXY(e)
    const { width, height } = this.host.size()
    if (x < 0 || y < 0 || x > width || y > height) return
    const axis = this.axisAt(x, y)
    e.preventDefault()
    if (axis === 'pane') this.host.paneScaleAt(y)?.reset()
    else if (axis) this.host.resetScale(axis)
    else this.host.plotDoubleClick(x, y)
    for (const layer of this.host.layers()) layer.leave?.()
    this.host.invalidateGeometry()
  }

  private beginPinch(): void {
    const entries = [...this.pointers.entries()]
    if (entries.length < 2) return
    const [[aId, a], [bId, b]] = entries
    const captured = this.capture?.layer ?? null
    this.capture = null
    this.scaleDrag = null
    this.priceLogPointerId = null
    this.host.setPriceLogControlHover(false)
    this.panning = false
    this.panPointerId = null
    this.panPriceAdjustable = false
    this.panPane = null
    const ts = this.host.timeScale()
    const plotWidth = Math.max(1, this.host.size().width - this.host.priceAxisWidth())
    ts.plotWidth = plotWidth
    this.pinch = {
      pointerIds: [aId, bId],
      startDist: Math.max(8, Math.hypot(b.x - a.x, b.y - a.y)),
      startRange: ts.range,
      end: ts.view.end,
    }
    // The second pointer takes over as a pinch. Clear the layer owner before
    // reporting the interruption so a re-entrant callback cannot re-arm it.
    if (captured) this.interruptLayer(captured)
  }

  private movePinch(): void {
    const pinch = this.pinch
    if (!pinch) return
    const a = this.pointers.get(pinch.pointerIds[0])
    const b = this.pointers.get(pinch.pointerIds[1])
    if (!a || !b) return
    const dist = Math.max(8, Math.hypot(b.x - a.x, b.y - a.y))
    const ts = this.host.timeScale()
    const plotWidth = Math.max(1, this.host.size().width - this.host.priceAxisWidth())
    const newRange = clampRange((pinch.startRange * pinch.startDist) / dist, ts.count, plotWidth)
    ts.view = rightAnchoredView(pinch.end, newRange)
    this.host.clampView()
    this.host.invalidateGeometry()
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return
    this.recentPresses = [...this.recentPresses.slice(-1), e.timeStamp]
    if (this.pointers.has(e.pointerId)) return
    // A pinch owns an exact pair. Extra contacts are deliberately ignored so
    // Map insertion/removal order can never swap the active pinch participants.
    if (this.pinch && this.pointers.size >= 2) return
    const { x, y } = this.localXY(e)
    this.pointers.set(e.pointerId, { x, y })
    this.captureNativePointer(e.pointerId)
    if (this.host.priceLogControlHit(x, y) && this.pointers.size === 1 && !this.capture && !this.pinch) {
      this.priceLogPointerId = e.pointerId
      this.panning = false
      this.panPointerId = null
      this.host.setPriceLogControlHover(true)
      for (const layer of this.host.layers()) layer.leave?.()
      this.canvas.style.cursor = 'pointer'
      this.lastCursor = 'pointer'
      e.preventDefault()
      return
    }
    this.host.setPriceLogControlHover(false)
    // A finger scales the price axes too; along the time axis it still pans.
    const hit = this.axisAt(x, y)
    const axis = e.pointerType === 'mouse' || hit !== 'time' ? hit : null
    if (axis && this.pointers.size === 1 && !this.capture && !this.pinch) {
      const pane = axis === 'pane' ? this.host.paneScaleAt(y) : null
      this.scaleDrag = axis === 'price'
        ? { kind: 'price', pointerId: e.pointerId, startY: y, startZoom: this.host.priceZoom() }
        : pane
          ? { kind: 'pane', pointerId: e.pointerId, startY: y, startZoom: pane.zoom(), handle: pane }
          : { kind: 'time', pointerId: e.pointerId, startX: x, startView: { ...this.host.timeScale().view } }
      this.panning = false
      this.panPointerId = null
      for (const layer of this.host.layers()) layer.leave?.()
      this.canvas.style.cursor = axis === 'time' ? 'ew-resize' : 'ns-resize'
      this.lastCursor = this.canvas.style.cursor
      e.preventDefault()
      return
    }
    if (this.pointers.size === 2) {
      this.beginPinch()
      return
    }
    if (this.pointers.size > 2 || this.pinch || this.capture) return
    for (const layer of this.host.topmostLayers()) {
      if (layer.pointerDown?.(x, y, e.pointerType, e.shiftKey, e.metaKey || e.ctrlKey)) {
        this.capture = { layer, pointerId: e.pointerId }
        this.panning = false
        this.panPointerId = null
        return
      }
    }
    this.beginPan(e.pointerId, x, y)
  }

  private onPointerMove = (e: PointerEvent): void => {
    // This listens on the window (a drag carries on outside the canvas). A
    // move over something else, with the pointer not on the chart and none of
    // its own held down, is not the chart's: nothing to do, no layout read.
    if (!this.inside && this.pointers.size === 0 && e.target instanceof Node && e.target !== this.canvas) return
    const { x, y } = this.localXY(e)
    const tracked = this.pointers.get(e.pointerId)
    if (tracked) Object.assign(tracked, { x, y })
    if (this.priceLogPointerId !== null) {
      if (!tracked || e.pointerId !== this.priceLogPointerId) return
      this.host.setPriceLogControlHover(this.host.priceLogControlHit(x, y))
      return
    }
    if (this.scaleDrag) {
      if (!tracked || e.pointerId !== this.scaleDrag.pointerId) return
      this.moveScaleDrag(x, y)
      this.syncCrosshairAt(x, y)
      return
    }
    if (this.pinch) {
      if (!tracked || !this.pinch.pointerIds.includes(e.pointerId)) return
      return this.movePinch()
    }
    if (this.capture) {
      if (!tracked || e.pointerId !== this.capture.pointerId) return
      this.capture.layer.pointerMove?.(x, y)
      this.host.invalidate()
      return
    }
    if (this.panning) {
      if (!tracked || e.pointerId !== this.panPointerId) return
      const ts = this.host.timeScale()
      const plotWidth = Math.max(1, this.host.size().width - this.host.priceAxisWidth())
      ts.plotWidth = plotWidth
      const dxBars = ((x - this.panStartX) / plotWidth) * (this.panStartView.end - this.panStartView.start)
      ts.view = { start: this.panStartView.start - dxBars, end: this.panStartView.end - dxBars }
      if (this.panPriceAdjustable) {
        const plotHeight = Math.max(1, this.host.mainRegion().height)
        const offset = this.panStartPriceOffset + ((y - this.panStartY) / plotHeight) * this.panStartPriceZoom * (this.host.isPriceInverted() ? -1 : 1)
        this.host.setPriceOffset(offset)
      }
      if (this.panPane) {
        const { handle, startOffset, startZoom } = this.panPane
        handle.setOffset(startOffset + ((y - this.panStartY) / Math.max(1, handle.height())) * startZoom)
      }
      this.host.clampView()
      this.host.invalidateGeometry()
      return
    }
    const { width, height } = this.host.size()
    // Over something on top of the chart (the drawing toolbar, a drawing's
    // floating editor, a legend's buttons), the chart isn't hovered: no
    // crosshair running on underneath it.
    const covered = e.target instanceof Node && e.target !== this.canvas
    const isInside = x >= 0 && y >= 0 && x <= width && y <= height && !covered
    if (!isInside) {
      this.host.setPriceLogControlHover(false)
      if (this.inside) {
        this.inside = false
        for (const layer of this.host.layers()) layer.leave?.()
        this.canvas.style.cursor = 'crosshair'
        this.lastCursor = 'crosshair'
        this.host.invalidate()
      }
      return
    }
    this.inside = true
    const overPriceLog = this.host.priceLogControlHit(x, y)
    this.host.setPriceLogControlHover(overPriceLog)
    if (overPriceLog) {
      for (const layer of this.host.layers()) layer.leave?.()
      if (this.lastCursor !== 'pointer') {
        this.canvas.style.cursor = 'pointer'
        this.lastCursor = 'pointer'
      }
      this.host.invalidate()
      return
    }
    const axis = this.axisAt(x, y)
    if (axis) {
      for (const layer of this.host.layers()) layer.leave?.()
      const next = axis === 'time' ? 'ew-resize' : 'ns-resize'
      if (next !== this.lastCursor) {
        this.canvas.style.cursor = next
        this.lastCursor = next
      }
      this.host.invalidate()
      return
    }
    let cursor: string | null = null
    for (const layer of this.host.topmostLayers()) {
      cursor = layer.hover?.(x, y) ?? null
      if (cursor) break
    }
    const next = cursor ?? 'crosshair'
    if (next !== this.lastCursor) {
      this.canvas.style.cursor = next
      this.lastCursor = next
    }
    // A layer whose look changed under the pointer asked for a whole paint itself.
    this.host.invalidateOverlay()
  }

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.pointers.has(e.pointerId)) return
    if (this.priceLogPointerId !== null) {
      if (e.pointerId !== this.priceLogPointerId) return
      const { x, y } = this.localXY(e)
      const activate = this.host.priceLogControlHit(x, y)
      this.priceLogPointerId = null
      this.pointers.delete(e.pointerId)
      this.releaseNativePointer(e.pointerId)
      if (activate) this.host.togglePriceLog()
      this.host.setPriceLogControlHover(activate)
      this.host.invalidateGeometry()
      return
    }
    if (this.scaleDrag) {
      if (e.pointerId !== this.scaleDrag.pointerId) return
      const { x, y } = this.localXY(e)
      this.scaleDrag = null
      this.pointers.delete(e.pointerId)
      this.releaseNativePointer(e.pointerId)
      this.syncCrosshairAt(x, y)
      this.host.invalidate()
      return
    }
    if (this.pinch) {
      if (!this.pinch.pointerIds.includes(e.pointerId)) return
      const otherId = this.pinch.pointerIds[0] === e.pointerId
        ? this.pinch.pointerIds[1]
        : this.pinch.pointerIds[0]
      this.pointers.delete(e.pointerId)
      const rest = this.pointers.get(otherId)
      this.pinch = null
      if (rest) {
        this.beginPan(otherId, rest.x, rest.y)
      } else {
        this.panning = false
        this.panPointerId = null
        this.panPriceAdjustable = false
        this.panPane = null
      }
      this.releaseNativePointer(e.pointerId)
      this.host.invalidate()
      return
    }
    if (this.capture) {
      if (e.pointerId !== this.capture.pointerId) return
      const { x, y } = this.localXY(e)
      const layer = this.capture.layer
      this.capture = null
      this.pointers.delete(e.pointerId)
      this.releaseNativePointer(e.pointerId)
      try {
        layer.pointerUp?.(x, y)
      } finally {
        this.host.invalidate()
      }
      return
    }
    if (this.panning && e.pointerId !== this.panPointerId) return
    // A press that didn't move is a click: a layer may take it after all.
    if (this.panning) {
      const { x, y } = this.localXY(e)
      if (Math.hypot(x - this.panStartX, y - this.panStartY) <= TAP_SLOP) {
        for (const layer of this.host.topmostLayers()) if (layer.tap?.(x, y)) break
      }
    }
    this.pointers.delete(e.pointerId)
    this.panning = false
    this.panPointerId = null
    this.panPriceAdjustable = false
    this.panPane = null
    this.releaseNativePointer(e.pointerId)
    this.host.invalidate()
  }

  private onPointerCancel = (e: PointerEvent): void => {
    if (!this.pointers.has(e.pointerId)) return
    if (this.priceLogPointerId !== null) {
      if (e.pointerId !== this.priceLogPointerId) return
      this.priceLogPointerId = null
      this.pointers.delete(e.pointerId)
      this.releaseNativePointer(e.pointerId)
      this.host.setPriceLogControlHover(false)
      this.host.invalidate()
      return
    }
    if (this.scaleDrag) {
      if (e.pointerId !== this.scaleDrag.pointerId) return
      this.scaleDrag = null
      this.pointers.delete(e.pointerId)
      this.releaseNativePointer(e.pointerId)
      this.host.invalidate()
      return
    }
    if (this.pinch) {
      if (!this.pinch.pointerIds.includes(e.pointerId)) return
      this.clearPointerOwnership()
      this.host.invalidate()
      return
    }
    if (this.capture) {
      if (e.pointerId !== this.capture.pointerId) return
      const layer = this.capture.layer
      this.capture = null
      this.pointers.delete(e.pointerId)
      this.releaseNativePointer(e.pointerId)
      try {
        this.interruptLayer(layer)
      } finally {
        this.host.invalidate()
      }
      return
    }
    if (this.panning && e.pointerId !== this.panPointerId) return
    // A press that didn't move is a click: a layer may take it after all.
    if (this.panning) {
      const { x, y } = this.localXY(e)
      if (Math.hypot(x - this.panStartX, y - this.panStartY) <= TAP_SLOP) {
        for (const layer of this.host.topmostLayers()) if (layer.tap?.(x, y)) break
      }
    }
    this.pointers.delete(e.pointerId)
    this.panning = false
    this.panPointerId = null
    this.panPriceAdjustable = false
    this.panPane = null
    this.releaseNativePointer(e.pointerId)
    this.host.invalidate()
  }

  /** System interruptions complete the gesture when the layer allows it. */
  private interruptLayer(layer: Layer): void {
    if (layer.pointerInterrupted) layer.pointerInterrupted()
    else layer.pointerCancel?.()
  }

  private onLostPointerCapture = (e: PointerEvent): void => {
    if (this.priceLogPointerId === e.pointerId) {
      this.priceLogPointerId = null
      this.pointers.delete(e.pointerId)
      this.host.setPriceLogControlHover(false)
      this.host.invalidate()
      return
    }
    if (this.scaleDrag?.pointerId === e.pointerId) {
      this.scaleDrag = null
      this.pointers.delete(e.pointerId)
      this.host.invalidate()
      return
    }
    if (this.capture?.pointerId === e.pointerId) {
      const layer = this.capture.layer
      this.capture = null
      this.pointers.delete(e.pointerId)
      try {
        this.interruptLayer(layer)
      } finally {
        this.host.invalidate()
      }
      return
    }
    if (this.pinch?.pointerIds.includes(e.pointerId)) {
      this.clearPointerOwnership()
      this.host.invalidate()
      return
    }
    if (this.panning && this.panPointerId === e.pointerId) {
      this.panning = false
      this.panPointerId = null
      this.panPriceAdjustable = false
      this.panPane = null
      this.pointers.delete(e.pointerId)
      this.host.invalidate()
    }
    // A normal pointerup clears its logical owner before native release. The
    // resulting lostpointercapture therefore reaches this handler as a no-op.
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || (!this.capture && this.priceLogPointerId === null && !this.scaleDrag && !this.panning && !this.pinch)) return
    const captured = this.clearPointerOwnership()
    try {
      captured?.pointerCancel?.()
    } finally {
      this.host.invalidate()
    }
  }

  private onPointerLeave = (): void => {
    this.host.setPriceLogControlHover(false)
    for (const layer of this.host.layers()) layer.leave?.()
    this.host.invalidate()
  }
}
