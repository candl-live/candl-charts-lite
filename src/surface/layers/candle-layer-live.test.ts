import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Candle } from '../../core/types'
import type { ChartType } from '../../chart/chart-types'
import { buildSeriesModel, type SeriesModel } from '../../chart/series-model'
import { DEFAULT_CHART_SETTINGS } from '../../chart/themes'
import { CandleLayer } from './candle-layer'

// Live bars: the layer takes one candle at a time without building its series
// again, a page of newer bars in one go, and ticks its countdown only while
// the countdown is on screen.

const MINUTE = 60_000
const T0 = Date.UTC(2026, 2, 2, 9, 0, 0)

function bars(count: number): Candle[] {
  const out: Candle[] = []
  let close = 100
  for (let i = 0; i < count; i += 1) {
    const open = close
    close = open + ((i * 7) % 11) - 5
    out.push({ time: T0 + i * MINUTE, open, high: Math.max(open, close) + 1, low: Math.min(open, close) - 1, close, volume: 5 + i })
  }
  return out
}

const seriesOf = (layer: CandleLayer): SeriesModel => (layer as unknown as { series: SeriesModel }).series
const plain = (model: SeriesModel): unknown => JSON.parse(JSON.stringify({ ...model, source: null }))

afterEach(() => {
  vi.useRealTimers()
})

describe('a live bar', () => {
  it('keeps the candles the indicators read as the same array, and the series as the same model', () => {
    const layer = new CandleLayer()
    layer.setCandles(bars(50))
    const data = layer.data
    const model = seriesOf(layer)
    const last = data[data.length - 1]
    expect(layer.updateLast({ ...last, close: last.close + 3, high: last.high + 3 })).toBe('replaced')
    expect(layer.updateLast({ ...last, time: last.time + MINUTE })).toBe('appended')
    expect(layer.data).toBe(data)
    expect(seriesOf(layer)).toBe(model)
    expect(layer.data).toHaveLength(51)
    layer.destroy()
  })

  it('gives the time scale its bar times only when a bar is added', () => {
    const layer = new CandleLayer()
    const sent: number[] = []
    layer.onTimesChange((times) => sent.push(times.length))
    layer.setCandles(bars(20))
    const last = layer.data[19]
    for (let i = 0; i < 5; i += 1) layer.updateLast({ ...last, close: last.close + i })
    expect(sent).toEqual([20])
    layer.updateLast({ ...last, time: last.time + MINUTE })
    expect(sent).toEqual([20, 21])
    layer.destroy()
  })

  for (const type of ['candles', 'heikin', 'renko', 'range', 'kagi', 'pnf', 'linebreak', 'line'] as ChartType[]) {
    it(`${type}: ticks, new bars, a bar put right and one put in all leave what building from the candles gives`, () => {
      const layer = new CandleLayer()
      layer.setChartType(type)
      layer.setCandles(bars(60))
      const check = (): void => {
        const model = seriesOf(layer)
        expect(plain(model)).toEqual(plain(buildSeriesModel(type, layer.data, [], model.box ?? undefined)))
      }
      let time = layer.data[59].time
      for (let step = 0; step < 40; step += 1) {
        const last = layer.data[layer.data.length - 1]
        if (step % 4 === 3) time += MINUTE
        const close = last.close + ((step * 5) % 9) - 4
        layer.updateLast({ time, open: last.close, high: Math.max(last.close, close) + 2, low: Math.min(last.close, close) - 2, close, volume: 3 })
        check()
      }
      // An ended bar put right, and one that was missing put in.
      const old = layer.data[10]
      expect(layer.updateLast({ ...old, close: old.close + 1, high: old.high + 2 })).toBe('replaced')
      check()
      expect(layer.updateLast({ ...old, time: old.time + MINUTE / 2 })).toBe('inserted')
      check()
      expect(layer.updateLast({ ...old, time: T0 - MINUTE })).toBe('stale')
      layer.destroy()
    })
  }
})

describe('a page of newer bars', () => {
  it('goes in with one build of the series and one set of bar times', () => {
    const layer = new CandleLayer()
    const sent: number[] = []
    let paints = 0
    layer.onTimesChange((times) => sent.push(times.length))
    layer.setCandles(bars(30))
    layer.onNeedsPaint(() => { paints += 1 })
    const last = layer.data[29]
    const page = Array.from({ length: 500 }, (_, i) => ({ ...last, time: last.time + (i + 1) * MINUTE }))
    // The page overlaps the bar held (a loader's page often starts on it), and carries one older than any held.
    expect(layer.appendCandles([{ ...last, close: 1 }, ...page, { ...last, time: T0 - MINUTE }])).toBe(501)
    expect(sent).toEqual([30, 530])
    expect(paints).toBe(1)
    expect(layer.data).toHaveLength(530)
    expect(layer.data[29].close).toBe(1)
    expect(layer.appendCandles([])).toBe(0)
    expect(sent).toHaveLength(2)
    layer.destroy()
  })

  it('hands over an array of its own, where a live bar keeps the one held: the indicators tell a page from a tick by it', () => {
    const layer = new CandleLayer()
    layer.setCandles(bars(30))
    const held = layer.data
    const last = held[29]
    layer.updateLast({ ...last, close: 2 })
    layer.updateLast({ ...last, time: last.time + MINUTE })
    expect(layer.data).toBe(held)
    const page = Array.from({ length: 5 }, (_, i) => ({ ...last, time: last.time + (i + 2) * MINUTE }))
    expect(layer.appendCandles(page)).toBe(5)
    expect(layer.data).not.toBe(held)
    expect(held).toHaveLength(31)
    expect(layer.data).toHaveLength(36)
    // A page with nothing new in it changes nothing.
    const after = layer.data
    expect(layer.appendCandles([{ ...last, time: T0 - MINUTE }])).toBe(0)
    expect(layer.data).toBe(after)
    layer.destroy()
  })
})

describe('the countdown timer', () => {
  /** A frame the layer can draw its live price tag in; `inView` false puts the price off the top. */
  function frame(inView: boolean): unknown {
    return {
      priceToY: () => (inView ? 100 : -50), plotTop: 0, plotHeight: 300, plotWidth: 500, width: 564,
      colors: { crosshairTagBg: '#222222', crosshairTagText: '#ffffff' },
      ts: { intervalMs: MINUTE }, percentBaseline: null, settings: DEFAULT_CHART_SETTINGS,
    }
  }
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get: (target, key) => (key in target ? target[key] : () => undefined),
    set: (target, key, value) => { target[key] = value; return true },
  })
  const drawTag = (layer: CandleLayer, inView: boolean): void => {
    ;(layer as unknown as { drawLastPrice(...args: unknown[]): void }).drawLastPrice(ctx, frame(inView), 112, T0, '#26a69a')
  }

  it('does not run until the countdown is drawn, repaints each second while it is, and stops a second after it is not', () => {
    vi.useFakeTimers()
    const layer = new CandleLayer()
    let paints = 0
    layer.setCandles(bars(5))
    layer.onNeedsPaint(() => { paints += 1 })
    vi.advanceTimersByTime(5_000)
    expect(paints).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
    // Drawn: a repaint a second for as long as each repaint draws it again.
    drawTag(layer, true)
    vi.advanceTimersByTime(1_000)
    expect(paints).toBe(1)
    drawTag(layer, true)
    vi.advanceTimersByTime(1_000)
    expect(paints).toBe(2)
    // The price went out of view: that repaint drew no countdown, so the timer goes.
    drawTag(layer, false)
    vi.advanceTimersByTime(5_000)
    expect(paints).toBe(2)
    expect(vi.getTimerCount()).toBe(0)
    // Back in view: it starts again.
    drawTag(layer, true)
    vi.advanceTimersByTime(1_000)
    expect(paints).toBe(3)
    layer.destroy()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not run with the countdown switched off', () => {
    vi.useFakeTimers()
    const layer = new CandleLayer()
    layer.setCandles(bars(5))
    layer.setCountdownShown(false)
    drawTag(layer, true)
    expect(vi.getTimerCount()).toBe(0)
    layer.destroy()
  })
})
