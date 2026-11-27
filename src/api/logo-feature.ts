// The CandL logo at the chart's bottom left. A chart loads this when the logo shows.
import { ensureStyleElement, escapeHtml } from './html'
import type { LogoSettings } from './logo'
import type { ChartSurface } from '../surface/chart-surface'
import type { ChartTheme } from './types'

/** The mark's gradient, top to bottom, in each theme. */
const GRADIENT: Record<ChartTheme, [string, string]> = { dark: ['#a78bfa', '#5b21b6'], light: ['#7c3aed', '#3b0764'] }
const SIZE = 18
let logos = 0

/** A link the logo can take: http or https; anything else is left out, with a warning. */
export function usableLink(link: unknown): string | null {
  if (link === null) return null
  if (typeof link === 'string' && /^https?:\/\//i.test(link)) return link
  console.warn('[candl-charts] logo.link takes an http or https address, or null')
  return null
}

/** The logo on the page: the candle mark and the word, small and subdued until the pointer is on it. */
export class ChartLogo {
  private element: HTMLElement | null = null
  private readonly gradient = `candl-logo-${++logos}`
  private key = ''
  private readonly observer: ResizeObserver | null

  constructor(private readonly host: HTMLElement, private readonly surface: ChartSurface) {
    // The price chart's foot moves with the box's height once there are panes below it.
    this.observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.place()) : null
    this.observer?.observe(host)
    ensureStyleElement('candl-charts-logo', '.candl-logo{position:absolute;z-index:4;left:8px;display:flex;align-items:center;gap:3px;height:18px;opacity:.6;font:600 12px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:inherit;text-decoration:none;transition:opacity .12s}.candl-logo:hover,.candl-logo:focus-visible{opacity:1}.candl-logo svg{width:18px;height:18px}')
  }

  /** Show it as `settings` say, in `theme`'s colours, with its text in `text`. */
  update(settings: LogoSettings, theme: ChartTheme, text: string): void {
    const key = `${settings.show}${settings.link}${theme}${text}`
    if (key === this.key) return
    this.key = key
    this.element?.remove()
    this.element = null
    if (!settings.show) return
    const [from, to] = GRADIENT[theme]
    const link = usableLink(settings.link)
    const element = document.createElement(link ? 'a' : 'span')
    element.className = 'candl-logo'
    element.setAttribute('aria-label', 'CandL')
    if (link) {
      element.setAttribute('href', link)
      element.setAttribute('target', '_blank')
      element.setAttribute('rel', 'noopener')
    } else element.setAttribute('role', 'img')
    element.style.color = text
    const id = escapeHtml(this.gradient)
    element.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="7" y1="2" x2="17" y2="22"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>`
      + `<line x1="12" y1="2" x2="12" y2="22" stroke="url(#${id})" stroke-width="2.2" stroke-linecap="round"/><rect x="7.25" y="6" width="9.5" height="12" rx="2.4" fill="url(#${id})"/></svg><span aria-hidden="true">CandL</span>`
    // A press on it is its own, not the start of a drag on the chart.
    element.addEventListener('pointerdown', (event) => event.stopPropagation())
    this.host.appendChild(element)
    this.element = element
    this.place()
  }

  /** Just above the foot of the price chart (the time axis, or the indicator panes below it). */
  place(): void {
    if (this.element) this.element.style.bottom = `${this.mainBottom() + 6}px`
  }

  /** A picture of the chart with the logo on it, when it shows. */
  picture(canvas: HTMLCanvasElement, theme: ChartTheme, text: string): HTMLCanvasElement {
    const width = this.host.clientWidth
    if (!this.element || width === 0) return canvas
    return paintLogo(canvas, canvas.width / width, this.mainBottom(), theme, text)
  }

  destroy(): void {
    this.observer?.disconnect()
    this.element?.remove()
    this.element = null
  }

  /** How far up from the chart box's foot the price chart ends. */
  private mainBottom(): number {
    const main = this.surface.computeMainRegion(this.surface.computeContentHeight())
    return this.surface.height - main.top - main.height
  }
}

/** The logo drawn on a picture of the chart, `bottom` CSS px up from its foot; `scale` is the picture's pixels per CSS px. */
function paintLogo(picture: HTMLCanvasElement, scale: number, bottom: number, theme: ChartTheme, text: string): HTMLCanvasElement {
  const copy = document.createElement('canvas')
  copy.width = picture.width
  copy.height = picture.height
  const ctx = copy.getContext('2d')
  if (!ctx) return picture
  ctx.drawImage(picture, 0, 0)
  ctx.scale(scale, scale)
  const x = 8
  const y = picture.height / scale - bottom - 6 - SIZE
  const k = SIZE / 24
  const [from, to] = GRADIENT[theme]
  const fill = ctx.createLinearGradient(x + 7 * k, y + 2 * k, x + 17 * k, y + 22 * k)
  fill.addColorStop(0, from)
  fill.addColorStop(1, to)
  ctx.globalAlpha = 0.6
  ctx.strokeStyle = ctx.fillStyle = fill
  ctx.lineWidth = 2.2 * k
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(x + 12 * k, y + 2 * k)
  ctx.lineTo(x + 12 * k, y + 22 * k)
  ctx.stroke()
  ctx.beginPath()
  ctx.roundRect(x + 7.25 * k, y + 6 * k, 9.5 * k, 12 * k, 2.4 * k)
  ctx.fill()
  ctx.fillStyle = text
  ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.fillText('CandL', x + SIZE + 3, y + SIZE / 2)
  return copy
}
