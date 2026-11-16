import type { Candle } from '../core/types'
import type { ChartSurface } from '../surface/chart-surface'
import { toBarData } from './bars'
import type { ChartEvents, ChartPointerEvent } from './events'

/**
 * Sends a chart's 'crosshairMove' and 'click' events. It listens to the page
 * only while one of them has a handler, so a chart nobody listens to does no
 * work per pointer move.
 */
export class PointerEvents {
  private stopMove: (() => void) | null = null
  private stopClick: (() => void) | null = null

  constructor(
    private readonly host: HTMLElement,
    private readonly surface: ChartSurface,
    private readonly candles: () => readonly Candle[],
    private readonly events: ChartEvents,
  ) {}

  /** An event got its first handler, or lost its last. */
  watch(name: string, on: boolean): void {
    if (name === 'crosshairMove') {
      this.stopMove?.()
      this.stopMove = on ? this.listenForMoves() : null
    } else if (name === 'click') {
      this.stopClick?.()
      this.stopClick = on ? this.listenForClicks() : null
    }
  }

  destroy(): void {
    this.stopMove?.()
    this.stopClick?.()
    this.stopMove = this.stopClick = null
  }

  private listenForMoves(): () => void {
    const host = this.host
    const move = (event: PointerEvent): void => this.events.emit('crosshairMove', this.at(event))
    const leave = (): void => this.events.emit('crosshairMove', null)
    host.addEventListener('pointermove', move)
    host.addEventListener('pointerleave', leave)
    return () => {
      host.removeEventListener('pointermove', move)
      host.removeEventListener('pointerleave', leave)
    }
  }

  private listenForClicks(): () => void {
    const host = this.host
    const click = (event: MouseEvent): void => {
      // The chart's own buttons are not the chart.
      if ((event.target as Element | null)?.closest?.('button')) return
      this.events.emit('click', this.at(event))
    }
    host.addEventListener('click', click)
    return () => host.removeEventListener('click', click)
  }

  /** What is under a pointer event: its place on the chart, and the time, price and bar there. */
  private at(event: MouseEvent): ChartPointerEvent {
    const box = this.host.getBoundingClientRect()
    const x = event.clientX - box.left
    const y = event.clientY - box.top
    const frame = this.surface.getFrame()
    const candles = this.candles()
    if (!frame || candles.length === 0) return { x, y, time: null, price: null, bar: null }
    const overPlot = x >= 0 && x <= frame.plotWidth
    // Bar i takes the plot from indexToX(i) to indexToX(i + 1).
    const index = Math.floor(frame.ts.xToIndex(x))
    const bar = overPlot && index >= 0 && index < candles.length ? candles[index] : null
    return {
      x,
      y,
      time: bar ? bar.time : frame.ts.indexToTime(index),
      price: overPlot ? this.surface.priceAtY(y) : null,
      bar: bar ? toBarData(bar) : null,
    }
  }
}
