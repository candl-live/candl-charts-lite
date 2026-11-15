// Mounting, resizing and destroying the surface.
import { reject } from '../../core/validate'
import { TimeScale } from '../../chart/scales'
import type { ChartSurface } from './index'

export function mount(surface: ChartSurface, container: HTMLElement): void {
  if (surface.destroyed) {
    reject('mount ignored — this chart was destroyed; create a new instance')
    return
  }
  // Stage a remount so a DOM/observer failure cannot detach a previously
  // healthy surface or leave its resize observer disconnected.
  const previousContainer = surface.container
  const previousParent = surface.canvas.parentElement
  const previousObserver = surface.ro
  let nextObserver: ResizeObserver | null = null
  try {
    container.appendChild(surface.canvas)
    nextObserver = new ResizeObserver(() => surface.resize())
    nextObserver.observe(container)
    surface.input.attach()
    surface.container = container
    surface.ro = nextObserver
    surface.resize()
    previousObserver?.disconnect()
  } catch (error) {
    nextObserver?.disconnect()
    surface.container = previousContainer
    surface.ro = previousObserver
    try { previousParent?.appendChild(surface.canvas) } catch { /* retain fail-closed state */ }
    if (previousContainer === null) surface.input.destroy()
    throw error
  }
}

export function destroy(surface: ChartSurface): void {
  if (surface.destroyed) return
  surface.destroyed = true
  cancelAnimationFrame(surface.raf)
  surface.ro?.disconnect()
  surface.ro = null
  surface.input.destroy()
  for (const e of surface.layers) e.layer.destroy?.()
  surface.layers = []
  surface.viewListeners.clear()
  surface.scaleModeListeners.clear()
  surface.userViewListeners.clear()
  surface.canvas.remove()
  surface.container = null
  surface.canvas.width = 0
  surface.canvas.height = 0
  surface.width = 0
  surface.height = 0
  surface.dirty = false
  surface.paintTimes = []
  surface.ts = new TimeScale()
  surface.timesArr = []
  surface.viewInitialised = false
  surface.priceZoom = 1
  surface.priceOffset = 0
  surface.priceMode = 'regular'
  surface.priceLogControlHover = false
  surface.priceLo = 0
  surface.priceHi = 1
  surface.lastFrame = null
}

export function resize(surface: ChartSurface): void {
  if (!surface.container || surface.destroyed) return
  const r = surface.container.getBoundingClientRect()
  surface.dpr = window.devicePixelRatio || 1
  surface.width = Math.max(0, Math.round(r.width))
  surface.height = Math.max(0, Math.round(r.height))
  surface.canvas.width = Math.round(surface.width * surface.dpr)
  surface.canvas.height = Math.round(surface.height * surface.dpr)
  // A narrower chart may draw fewer bars (zoom.ts).
  surface.ts.plotWidth = Math.max(0, surface.width - surface.axisWidth)
  if (surface.restingFitPending && surface.width > 0 && surface.ts.count > 0) {
    surface.restingFitPending = false
    const visible = Math.min(surface.restingBarCount(), surface.ts.count)
    surface.ts.view = { start: surface.ts.count - visible, end: surface.ts.count + surface.chartSettings.marginRight }
  }
  surface.clampView()
  surface.invalidateGeometry()
}
