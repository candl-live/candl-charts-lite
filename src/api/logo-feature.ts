// The CandL logo at the chart's bottom left. A chart loads this when the logo shows.
import { ensureStyleElement, escapeHtml } from './html'
import type { LogoSettings } from './logo'
import type { ChartSurface } from '../surface/chart-surface'
import type { ChartTheme } from './types'
import type { ChartColors } from '../chart/themes'

/** The mark's gradient, top to bottom, in each theme. */
const GRADIENT: Record<ChartTheme, [string, string]> = { dark: ['#a78bfa', '#5b21b6'], light: ['#7c3aed', '#3b0764'] }
/** The word's colour in each theme: the bars' muted text. */
const INK: Record<ChartTheme, string> = { dark: '#dbdbdb', light: '#0f0f0f' }
/** The mark's box (it is drawn from x 7 to 17, y 0.5 to 23.5 of the 24 grid), the word's size, and the gap between. */
const MARK_W = 12.2
const MARK_H = 28
const FONT = '500 18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
const LIFT = 10
let logos = 0

/** A link the logo can take: http or https; anything else is left out, with a warning. */
export function usableLink(link: unknown): string | null {
  if (link === null) return null
  if (typeof link === 'string' && /^https?:\/\//i.test(link)) return link
  console.warn('[candl-charts] logo.link takes an http or https address, or null')
  return null
}

/** The logo on the page: the candle mark and the word, at the price chart's foot on the left. */
export class ChartLogo {
  private element: HTMLElement | null = null
  private readonly gradient = `candl-logo-${++logos}`
  private key = ''
  private left = 14
  private readonly observer: ResizeObserver | null

  constructor(private readonly host: HTMLElement, private readonly surface: ChartSurface) {
    // The price chart's foot moves with the box's height once there are panes below it.
    this.observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.place()) : null
    this.observer?.observe(host)
    ensureStyleElement('candl-charts-logo', `.candl-logo{position:absolute;z-index:4;display:inline-flex;align-items:center;gap:6px;height:36px;padding:0;font:${FONT};letter-spacing:-0.02em;line-height:1;color:inherit;text-decoration:none;cursor:pointer;user-select:none;-webkit-font-smoothing:antialiased}.candl-logo svg{width:${MARK_W}px;height:${MARK_H}px;flex:none}`)
  }

  /** Show it as `settings` say, in `theme`'s colours, with its text in `text`. */
  update(settings: LogoSettings, theme: ChartTheme, _colors?: ChartColors): void {
    const text = INK[theme]
    const key = `${settings.show}${settings.link}${theme}`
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
      element.title = 'CandL'
    } else element.setAttribute('role', 'img')
    element.style.color = text
    const id = escapeHtml(this.gradient)
    element.innerHTML = `<svg viewBox="7 0.5 10 23" aria-hidden="true"><defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="7" y1="2" x2="17" y2="22"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>`
      + `<line x1="12" y1="2" x2="12" y2="22" stroke="url(#${id})" stroke-width="2.2" stroke-linecap="round"/><rect x="7.25" y="6" width="9.5" height="12" rx="2.4" fill="url(#${id})"/></svg><span aria-hidden="true">CandL</span>`
    // A press on it is its own, not the start of a drag on the chart.
    element.addEventListener('pointerdown', (event) => event.stopPropagation())
    this.host.appendChild(element)
    this.element = element
    this.setLeft(this.left)
    this.place()
  }

  /** Its left edge in the chart's box: past the drawing sidebar when there is one (candl.live's 58 px, else 14). */
  setLeft(px: number): void {
    this.left = px
    if (this.element) this.element.style.left = `${px}px`
  }

  /** Just above the foot of the price chart (the time axis, or the indicator panes below it). */
  place(): void {
    if (this.element) this.element.style.bottom = `${this.mainBottom() + LIFT}px`
  }

  /** A picture of the chart with the logo on it, when it shows. */
  picture(canvas: HTMLCanvasElement, theme: ChartTheme, _text?: string): HTMLCanvasElement {
    const width = this.host.clientWidth
    if (!this.element || width === 0) return canvas
    return paintLogo(canvas, canvas.width / width, this.mainBottom(), theme, this.left)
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

/** The logo drawn on a picture of the chart, as it stands on the page: `bottom` CSS px up from its foot; `scale` is the picture's pixels per CSS px. */
function paintLogo(picture: HTMLCanvasElement, scale: number, bottom: number, theme: ChartTheme, LEFT: number): HTMLCanvasElement {
  const copy = document.createElement('canvas')
  copy.width = picture.width
  copy.height = picture.height
  const ctx = copy.getContext('2d')
  if (!ctx) return picture
  ctx.drawImage(picture, 0, 0)
  ctx.scale(scale, scale)
  // The 36 px box's middle; the mark's 10 x 23 grid units fill its 12.2 x 28 px.
  const middle = picture.height / scale - bottom - LIFT - 18
  const k = MARK_H / 23
  const x = (gx: number): number => LEFT + (gx - 7) * k
  const y = (gy: number): number => middle - MARK_H / 2 + (gy - 0.5) * k
  const [from, to] = GRADIENT[theme]
  const fill = ctx.createLinearGradient(x(7), y(2), x(17), y(22))
  fill.addColorStop(0, from)
  fill.addColorStop(1, to)
  ctx.strokeStyle = ctx.fillStyle = fill
  ctx.lineWidth = 2.2 * k
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(x(12), y(2))
  ctx.lineTo(x(12), y(22))
  ctx.stroke()
  ctx.beginPath()
  ctx.roundRect(x(7.25), y(6), 9.5 * k, 12 * k, 2.4 * k)
  ctx.fill()
  ctx.fillStyle = INK[theme]
  ctx.font = FONT
  ctx.textBaseline = 'middle'
  ctx.fillText('CandL', LEFT + MARK_W + 6, middle)
  return copy
}
