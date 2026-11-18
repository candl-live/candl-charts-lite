// Mounting, resizing and destroying the surface.
import { reject } from '../../core/validate'
import { TimeScale } from '../../chart/scales'
import { forgetTextWidths } from '../text-width'
import { forgetAxisTextWidth } from './axes'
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
    // After the chart's canvas, so it is the first canvas in the container still.
    container.appendChild(surface.overlay.canvas)
    nextObserver = new ResizeObserver(() => surface.resize())
    nextObserver.observe(container)
    surface.input.attach()
    surface.container = container
    surface.ro = nextObserver
    surface.resize()
    previousObserver?.disconnect()
    watchOnScreen(surface)
    watchPixelRatio(surface)
    watchFonts(surface)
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
  surface.io?.disconnect()
  surface.io = null
  surface.stopPixelRatioWatch?.()
  surface.stopPixelRatioWatch = null
  surface.stopFontWatch?.()
  surface.stopFontWatch = null
  surface.input.destroy()
  for (const e of surface.layers) e.layer.destroy?.()
  surface.layers = []
  surface.viewListeners.clear()
  surface.scaleModeListeners.clear()
  surface.userViewListeners.clear()
  surface.canvas.remove()
  surface.overlay.destroy()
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

/**
 * Off screen (scrolled away, or in a part of the page that isn't shown) the
 * chart doesn't paint: what it missed is painted once, when it comes back.
 */
function watchOnScreen(surface: ChartSurface): void {
  surface.io?.disconnect()
  surface.io = null
  surface.setOnScreen(true)
  if (typeof IntersectionObserver !== 'function') return
  const observer = new IntersectionObserver((entries) => {
    const latest = entries[entries.length - 1]
    if (latest) surface.setOnScreen(latest.isIntersecting)
  })
  observer.observe(surface.canvas)
  surface.io = observer
}

/**
 * The screen's pixel ratio changes with no resize when the window moves to
 * another display or the page is zoomed: the canvas is sized again for it, or
 * the chart would stay blurred until the next resize.
 */
function watchPixelRatio(surface: ChartSurface): void {
  surface.stopPixelRatioWatch?.()
  surface.stopPixelRatioWatch = null
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
  let query: MediaQueryList | null = null
  const changed = (): void => {
    arm()
    surface.resize()
  }
  // A query only tells when the ratio stops being the one it names: armed again for each new one.
  const arm = (): void => {
    query?.removeEventListener('change', changed)
    query = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
    query.addEventListener('change', changed)
  }
  try {
    arm()
  } catch {
    return
  }
  surface.stopPixelRatioWatch = () => query?.removeEventListener('change', changed)
}

/** A font that finishes loading changes how wide text is: the widths kept are measured again. */
function watchFonts(surface: ChartSurface): void {
  surface.stopFontWatch?.()
  surface.stopFontWatch = null
  const fonts = typeof document === 'undefined' ? undefined : document.fonts
  if (!fonts || typeof fonts.addEventListener !== 'function') return
  const loaded = (): void => {
    forgetTextWidths()
    forgetAxisTextWidth(surface)
    surface.invalidate()
  }
  fonts.addEventListener('loadingdone', loaded)
  surface.stopFontWatch = () => fonts.removeEventListener('loadingdone', loaded)
}

export function resize(surface: ChartSurface): void {
  if (!surface.container || surface.destroyed) return
  const r = surface.container.getBoundingClientRect()
  const dpr = window.devicePixelRatio || 1
  const width = Math.max(0, Math.round(r.width))
  const height = Math.max(0, Math.round(r.height))
  const pixelWidth = Math.round(width * dpr)
  const pixelHeight = Math.round(height * dpr)
  // Setting a canvas's size clears it and makes a new backing store, even to
  // the size it has: the same size again (an observer's first call after
  // mounting, a resize() from the host) only paints.
  if (width === surface.width && height === surface.height && dpr === surface.dpr &&
    surface.canvas.width === pixelWidth && surface.canvas.height === pixelHeight && !surface.restingFitPending) {
    surface.invalidate()
    return
  }
  surface.dpr = dpr
  surface.width = width
  surface.height = height
  if (surface.canvas.width !== pixelWidth) surface.canvas.width = pixelWidth
  if (surface.canvas.height !== pixelHeight) surface.canvas.height = pixelHeight
  surface.overlay.size(pixelWidth, pixelHeight)
  // A narrower chart may draw fewer bars (zoom.ts).
  surface.ts.plotWidth = Math.max(0, surface.width - surface.axisWidth)
  if (surface.restingFitPending && surface.width > 0 && surface.ts.count > 0) {
    surface.restingFitPending = false
    const visible = Math.min(surface.restingBarCount(), surface.ts.count)
    surface.ts.view = { start: surface.ts.count - visible, end: surface.ts.count + surface.chartSettings.marginRight }
  }
  surface.clampView()
  surface.invalidateGeometry()
  // The new size left the canvas blank: painted now, before the browser shows
  // it, not a frame later (which flickered while an edge was dragged).
  surface.paintNow()
}
