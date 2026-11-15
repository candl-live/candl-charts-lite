import { DEFAULT_CHART_SETTINGS, type ChartSettings } from '../chart/themes'
import { describe, expect, it } from 'vitest'
import { TimeScale, DEFAULT_TIME_STYLE } from '../chart/scales'
import type { Candle } from '../core/types'
import type { SurfaceFrame } from '../surface/types'
import { DrawingLayer } from './drawing-layer'

// The OHLCV legend at the chart's top left is text straight on the chart: no
// box behind it, just a halo in the chart's colour around the letters, at the
// indicator legend's size (e2e/ohlc-legend.spec.ts compares the two on the page).
// Chart settings > Status line chooses its parts and can give it a backdrop.

const HOUR = 3_600_000
const T0 = Date.UTC(2026, 8, 30)
const times = Array.from({ length: 40 }, (_, index) => T0 + index * HOUR)
const candles: Candle[] = times.map((time) => ({ time, open: 300, high: 310, low: 290, close: 305, volume: 1 }))

function frame(bg: string, settings: Partial<ChartSettings> = {}): SurfaceFrame {
  const ts = new TimeScale()
  ts.setTimes(times)
  ts.plotWidth = 1000
  ts.view = { start: 0, end: 50 }
  return {
    width: 1064, height: 622, plotWidth: 1000, plotTop: 0, plotHeight: 400, contentHeight: 600,
    priceToY: (price: number) => 400 - price,
    yToPrice: (y: number) => 400 - y,
    timeToX: (time: number) => ts.timeToX(time),
    xToTime: (x: number) => ts.xToTime(x),
    ts,
    priceScale: {} as SurfaceFrame['priceScale'],
    settings: { ...DEFAULT_CHART_SETTINGS, ...settings }, time: DEFAULT_TIME_STYLE,
    colors: { crosshair: '#888', crosshairTagBg: '#000', crosshairTagText: '#fff', bg, up: '#089981', down: '#F23645', text: '#fff', mutedText: '#ccc' } as SurfaceFrame['colors'],
  } as SurfaceFrame
}

/** A 2D context that records fills, filled texts and outlined texts, each
 *  with the colour it was drawn in. */
function recordingContext() {
  const state: Record<string | symbol, unknown> = {}
  const drawn: string[] = []
  const fonts = new Map<string, string>()
  const ctx = new Proxy(state, {
    get: (target, key) => {
      if (key === 'fill') return () => { drawn.push(`fill ${String(target.fillStyle)}`) }
      if (key === 'fillRect') return () => { drawn.push(`fillRect ${String(target.fillStyle)}`) }
      if (key === 'fillText') return (text: string) => { drawn.push(`fillText ${String(target.fillStyle)} ${text}`); fonts.set(text, String(target.font)) }
      if (key === 'strokeText') return (text: string) => { drawn.push(`strokeText ${String(target.strokeStyle)} ${text}`) }
      if (key === 'measureText') return (text: string) => ({ width: text.length * 6 })
      return key in target ? target[key] : () => undefined
    },
    set: (target, key, value) => { target[key] = value; return true },
  }) as unknown as CanvasRenderingContext2D
  return { ctx, drawn, fonts }
}

describe('the OHLCV legend', () => {
  for (const bg of ['#0F0F0F', '#FFFFFF']) {
    it(`sits straight on the chart, no box behind it (${bg})`, () => {
      const { ctx, drawn, fonts } = recordingContext()
      new DrawingLayer({ getCandles: () => candles, intervalMs: HOUR }).render(ctx, frame(bg))
      // The bar's values, its change from the bar before, then its volume.
      for (const piece of ['O 300.00', 'H 310.00', 'L 290.00', 'C 305.00', '0.00 (0.00%)', 'Vol 1.00']) {
        // The halo, in the chart's own colour, then the text over it.
        expect(drawn).toContain(`strokeText ${bg} ${piece}`)
        expect(drawn.some((entry) => entry.startsWith('fillText ') && entry.endsWith(` ${piece}`))).toBe(true)
        // 12px, as the indicator legend rows are.
        expect(fonts.get(piece)).toMatch(/^500 12px /)
      }
      // Nothing filled in the chart's colour: no box.
      expect(drawn.filter((entry) => entry === `fill ${bg}` || entry === `fillRect ${bg}`)).toEqual([])
    })
  }

  it('shows only the parts the status line is set to', () => {
    const { ctx, drawn } = recordingContext()
    new DrawingLayer({ getCandles: () => candles, intervalMs: HOUR }).render(ctx, frame('#0F0F0F', { legendValues: false, legendVolume: false }))
    const texts = drawn.filter((entry) => entry.startsWith('fillText ')).map((entry) => entry.split(' ').slice(2).join(' '))
    expect(texts).toEqual(['0.00 (0.00%)'])
  })

  it('a backdrop in the chart’s colour when the status line has a background', () => {
    const { ctx, drawn } = recordingContext()
    new DrawingLayer({ getCandles: () => candles, intervalMs: HOUR }).render(ctx, frame('#0F0F0F', { legendBackground: true }))
    expect(drawn).toContain('fill #0F0F0F')
  })

  it('the last day’s change: the last close against the previous day’s', () => {
    // 40 hourly bars from 30 Sep 00:00 UTC: 1 Oct's bars follow 30 Sep's last (close 305).
    const rising = candles.map((candle, index) => index === candles.length - 1 ? { ...candle, close: 335.5 } : candle)
    const { ctx, drawn } = recordingContext()
    new DrawingLayer({ getCandles: () => rising, intervalMs: HOUR }).render(ctx, frame('#0F0F0F', { legendDayChange: true }))
    expect(drawn.some((entry) => entry.startsWith('fillText ') && entry.endsWith(' Day +30.50 (+10.00%)'))).toBe(true)
  })
})
