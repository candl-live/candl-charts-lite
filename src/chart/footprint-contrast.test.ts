import { describe, expect, it } from 'vitest'
import type { Candle } from '../core/types'
import type { SurfaceFrame } from '../surface/types'
import { blend, contrastRatio } from './contrast'
import { PriceScale, TimeScale, DEFAULT_TIME_STYLE } from './scales'
import { buildSeriesModel } from './series-model'
import { drawFootprint } from './series-renderers/profiles'
import { THEMES, DEFAULT_CHART_SETTINGS } from './themes'

// The footprint's numbers sit on cells shaded from the candle colours and on
// a footer tag; each must read at AA on whatever it is drawn over, in both
// themes (the point-of-control cell once had white on green, 3.4:1).

const HOUR = 3_600_000
const T0 = Date.UTC(2026, 8, 30)
const candles: Candle[] = [0, 1, 2].map((k) => ({
  time: T0 + k * HOUR, open: 100 + k, high: 110 + k, low: 90 + k, close: k % 2 ? 95 + k : 105 + k, volume: 100,
}))
// One-minute bars inside each hour, up and down, of uneven volume.
const minutes: Candle[] = candles.flatMap((candle) => Array.from({ length: 60 }, (_, m) => {
  const open = candle.low + ((m * 7) % 19) + 0.5
  const close = open + (m % 2 ? -1.5 : 1.5)
  const volume = 1 + (m % 13)
  // Taker-buy volume splits each bar into the buy and sell columns.
  return { time: candle.time + m * 60_000, open, high: Math.max(open, close) + 0.5, low: Math.min(open, close) - 0.5, close, volume, buyVolume: volume * (m % 3 ? 0.7 : 0.2) }
}))

function frameFor(theme: 'dark' | 'light'): SurfaceFrame {
  const ts = new TimeScale()
  ts.setTimes(candles.map((candle) => candle.time))
  ts.plotWidth = 1000
  ts.view = { start: 0, end: 4 }
  const priceScale = new PriceScale(0, 600, 85, 115)
  return {
    width: 1064, height: 622, plotWidth: 1000, plotTop: 0, plotHeight: 600, contentHeight: 600,
    priceToY: (price: number) => priceScale.priceToY(price),
    yToPrice: (y: number) => priceScale.yToPrice(y),
    timeToX: (time: number) => ts.timeToX(time),
    xToTime: (x: number) => ts.xToTime(x),
    settings: DEFAULT_CHART_SETTINGS, time: DEFAULT_TIME_STYLE,
    ts, priceScale, colors: THEMES[theme],
  } as SurfaceFrame
}

/** A 2D context that keeps the last fill, as it looks over the chart, as the
 *  backdrop of the text drawn after it. */
function recordingContext(chartBg: string) {
  const state = { fillStyle: '#000000', globalAlpha: 1 }
  const stack: Array<typeof state> = []
  let backdrop = chartBg
  const texts: Array<{ text: string; color: string; backdrop: string }> = []
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get: (target, key) => {
      if (key === 'fillStyle' || key === 'globalAlpha') return state[key]
      if (key === 'save') return () => { stack.push({ ...state }) }
      if (key === 'restore') return () => { Object.assign(state, stack.pop() ?? state) }
      if (key === 'fillRect' || key === 'fill') return () => { backdrop = blend(state.fillStyle, chartBg, state.globalAlpha) }
      if (key === 'fillText') return (text: string) => { texts.push({ text, color: blend(state.fillStyle, backdrop, state.globalAlpha), backdrop }) }
      if (key === 'measureText') return (text: string) => ({ width: text.length * 6 })
      return key in target ? target[key] : () => undefined
    },
    set: (target, key, value) => {
      if (key === 'fillStyle') state.fillStyle = String(value)
      else if (key === 'globalAlpha') state.globalAlpha = Number(value)
      else target[key] = value
      return true
    },
  }) as unknown as CanvasRenderingContext2D
  return { ctx, texts }
}

describe('footprint numbers', () => {
  for (const theme of ['dark', 'light'] as const) {
    it(`read on their cells and footer in the ${theme} theme`, () => {
      const frame = frameFor(theme)
      const { ctx, texts } = recordingContext(frame.colors.bg)
      drawFootprint(ctx, buildSeriesModel('footprint', candles, minutes), 0, 2, frame)
      expect(texts.map((entry) => entry.text)).toEqual(expect.arrayContaining(['Delta', 'Total']))
      expect(texts.length).toBeGreaterThan(20)
      const unreadable = texts.filter((entry) => contrastRatio(entry.color, entry.backdrop) < 4.5)
      expect(unreadable).toEqual([])
    })
  }
})
