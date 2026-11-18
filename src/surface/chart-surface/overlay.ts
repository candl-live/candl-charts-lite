// A second canvas over the chart for what follows the pointer: the crosshair, its tags and the legend.
import type { Layer } from '../types'
import { renderLayers } from './paint'
import type { ChartSurface } from './index'

/**
 * The layers that change with every pointer move draw on a canvas of their
 * own, over the chart. A move then repaints only them, on a clear canvas,
 * and the bars, indicators, drawings and axes under them stay as they were.
 * The overlay takes no pointer events: the chart's canvas under it gets them all.
 */
export class Overlay {
  readonly canvas: HTMLCanvasElement
  readonly ctx: CanvasRenderingContext2D
  private raf = 0
  private pending = false

  constructor() {
    this.canvas = document.createElement('canvas')
    this.canvas.className = 'candl-overlay'
    this.canvas.setAttribute('aria-hidden', 'true')
    this.canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none'
    const ctx = this.canvas.getContext('2d')
    if (!ctx) throw new Error('2D context unavailable')
    this.ctx = ctx
  }

  /** Same size, in device pixels, as the chart's canvas. */
  size(pixelWidth: number, pixelHeight: number): void {
    if (this.canvas.width !== pixelWidth) this.canvas.width = pixelWidth
    if (this.canvas.height !== pixelHeight) this.canvas.height = pixelHeight
  }

  /** Paint on the next frame, once however often asked. */
  request(paint: () => void): void {
    if (this.pending) return
    this.pending = true
    this.raf = requestAnimationFrame(() => {
      this.pending = false
      paint()
    })
  }

  /** A full paint is drawing the overlay now: the frame asked for is no longer needed. */
  cancel(): void {
    if (!this.pending) return
    cancelAnimationFrame(this.raf)
    this.pending = false
  }

  destroy(): void {
    this.cancel()
    this.canvas.remove()
    this.canvas.width = 0
    this.canvas.height = 0
  }
}

/** Draws the overlay's layers on the frame of the chart's last paint. */
export function paintOverlay(surface: ChartSurface, layers: readonly Layer[]): void {
  const overlay = surface.overlay
  overlay.cancel()
  const frame = surface.lastFrame
  const ctx = overlay.ctx
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, overlay.canvas.width, overlay.canvas.height)
  ctx.restore()
  if (!frame || layers.length === 0 || surface.destroyed || surface.width === 0 || surface.height === 0) return
  ctx.save()
  ctx.scale(surface.dpr, surface.dpr)
  renderLayers(ctx, layers, frame, surface.width, surface.height, surface.dpr)
  ctx.restore()
}

/** The chart as one picture: its canvas with the overlay drawn over it. */
export function composite(surface: ChartSurface): HTMLCanvasElement {
  const base = surface.canvas
  const top = surface.overlay.canvas
  if (top.width === 0 || top.height === 0) return base
  const picture = document.createElement('canvas')
  picture.width = base.width
  picture.height = base.height
  const ctx = picture.getContext('2d')
  if (!ctx) return base
  ctx.drawImage(base, 0, 0)
  ctx.drawImage(top, 0, 0)
  return picture
}
