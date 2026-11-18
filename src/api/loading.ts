import { DEFAULT_LOAD_TIMEOUT_MS } from './feed'
import { words } from '../core/locale'
import type { ChartTheme } from './types'

/** How the chart loads its bars. */
export interface LoadingOptions {
  /** Milliseconds the data loader has to answer before the load counts as failed and is tried again. Default 20000; false waits as long as it takes. */
  timeout?: number | false
  /** Ask again after a failed or timed-out load: after 1 s, then 2, 4… up to 30 s. Default true. Without it, a failed first load stays failed until reload(). */
  retry?: boolean
  /** A small spinner in the middle of the chart while its first bars load. Default true. */
  indicator?: boolean
}

export interface LoadingSettings {
  timeoutMs: number | null
  retry: boolean
  indicator: boolean
}

/** The options as the chart runs them; what can't be used keeps its default, with a warning. */
export function loadingSettings(options: LoadingOptions | undefined): LoadingSettings {
  const settings: LoadingSettings = { timeoutMs: DEFAULT_LOAD_TIMEOUT_MS, retry: true, indicator: true }
  if (options === undefined) return settings
  if (typeof options !== 'object' || options === null) {
    console.warn('[candl-charts] loading takes an object, e.g. { timeout: 10000 }')
    return settings
  }
  const { timeout, retry, indicator } = options
  if (timeout === false || timeout === 0) settings.timeoutMs = null
  else if (typeof timeout === 'number' && Number.isFinite(timeout) && timeout > 0) settings.timeoutMs = timeout
  else if (timeout !== undefined) console.warn('[candl-charts] loading.timeout must be a number of milliseconds above 0, or false')
  if (typeof retry === 'boolean') settings.retry = retry
  else if (retry !== undefined) console.warn('[candl-charts] loading.retry must be true or false')
  if (typeof indicator === 'boolean') settings.indicator = indicator
  else if (indicator !== undefined) console.warn('[candl-charts] loading.indicator must be true or false')
  return settings
}

const SIZE = 28
const RING = { light: 'rgba(19, 23, 34, 0.12)', dark: 'rgba(255, 255, 255, 0.14)' }
const ARC = { light: 'rgba(19, 23, 34, 0.55)', dark: 'rgba(255, 255, 255, 0.6)' }

/**
 * A ring that turns in the middle of the chart. It is drawn with inline
 * styles and turned with the Web Animations API, so a page's
 * Content-Security-Policy needs nothing extra for it. It shows only after a
 * short moment, so a fast loader never flashes it.
 */
export class LoadingIndicator {
  private readonly element: HTMLDivElement
  private animation: Animation | null = null
  private showTimer: ReturnType<typeof setTimeout> | undefined
  private shown = false

  constructor(container: HTMLElement, private theme: ChartTheme, private readonly delayMs = 150) {
    this.element = document.createElement('div')
    this.element.className = 'candl-loading'
    this.element.setAttribute('role', 'status')
    this.element.setAttribute('aria-label', words().loading)
    this.element.style.cssText = `position:absolute;left:50%;top:50%;width:${SIZE}px;height:${SIZE}px;margin:${-SIZE / 2}px 0 0 ${-SIZE / 2}px;`
      + 'box-sizing:border-box;border-radius:50%;border:3px solid;pointer-events:none;display:none;z-index:3'
    this.paint()
    container.appendChild(this.element)
  }

  show(): void {
    if (this.shown || this.showTimer !== undefined) return
    this.showTimer = setTimeout(() => {
      this.showTimer = undefined
      this.shown = true
      this.element.style.display = 'block'
      if (typeof this.element.animate === 'function') {
        this.animation = this.element.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: 800, iterations: Infinity })
      }
    }, this.delayMs)
  }

  hide(): void {
    if (this.showTimer !== undefined) clearTimeout(this.showTimer)
    this.showTimer = undefined
    if (!this.shown) return
    this.shown = false
    this.animation?.cancel()
    this.animation = null
    this.element.style.display = 'none'
  }

  /** Whether it is on screen (not counting the moment before it shows). */
  get visible(): boolean {
    return this.shown
  }

  setTheme(theme: ChartTheme): void {
    this.theme = theme
    this.paint()
  }

  dispose(): void {
    this.hide()
    this.element.remove()
  }

  private paint(): void {
    this.element.style.borderColor = RING[this.theme]
    this.element.style.borderTopColor = ARC[this.theme]
  }
}
