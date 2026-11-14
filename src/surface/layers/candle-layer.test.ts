import { DEFAULT_CHART_SETTINGS, THEMES } from '../../chart/themes'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { contrastRatio, ensureContrast } from '../../chart/contrast'
import type { Candle, Theme } from '../../core/types'
import { TimeScale } from '../../chart/scales'
import { buildSeriesModel } from '../../chart/series-model'
import { CandleLayer, STALE_TAG_COLOR, barCountdownText } from './candle-layer'

// The countdown under the live price tag counts down the timeframe's bar.

const MINUTE = 60_000
const T0 = Date.UTC(2026, 9, 11, 9, 0, 0)

/** A steady rise: the box size is about one candle's move, and each candle
 *  makes one or more range or Renko bars. */
function swinging(count: number): Candle[] {
  const out: Candle[] = []
  let close = 100
  for (let i = 0; i < count; i += 1) {
    const open = close
    close = open + (i % 3 === 0 ? 30 : 4)
    out.push({ time: T0 + i * MINUTE, open, high: close + 1, low: open - 1, close, volume: 10 })
  }
  return out
}

/** A canvas that records the text it's asked to draw. */
function recordingContext(): { ctx: CanvasRenderingContext2D; texts: string[] } {
  const texts: string[] = []
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get: (target, key) => (key === 'fillText' ? (text: string) => texts.push(text) : key in target ? target[key] : () => undefined),
    set: (target, key, value) => {
      target[key] = value
      return true
    },
  }) as unknown as CanvasRenderingContext2D
  return { ctx, texts }
}

/** Draws the live price tag, with its countdown, as the layer does after its candles. */
function drawTag(layer: CandleLayer, scaleIntervalMs: number, barTime: number): string[] {
  const { ctx, texts } = recordingContext()
  const frame = {
    priceToY: () => 100, plotTop: 0, plotHeight: 300, plotWidth: 500, width: 564,
    colors: { crosshairTagBg: '#222222', crosshairTagText: '#ffffff' },
    ts: { intervalMs: scaleIntervalMs }, percentBaseline: null, settings: DEFAULT_CHART_SETTINGS,
  }
  ;(layer as unknown as { drawLastPrice(...args: unknown[]): void }).drawLastPrice(ctx, frame, 112, barTime, '#26a69a')
  return texts
}

afterEach(() => {
  vi.useRealTimers()
})

describe('the bar countdown', () => {
  it('reads the time left in the bar', () => {
    expect(barCountdownText(T0, MINUTE, T0 + 20_000)).toBe('00:40')
    expect(barCountdownText(T0, 4 * 60 * MINUTE, T0 + 61 * MINUTE)).toBe('2:59:00')
    expect(barCountdownText(T0, MINUTE, T0 + 90_000)).toBe('00:00')
  })

  it('a re-binned chart’s scale thinks its bars are 1 ms long (their times are kept apart by 1 ms)', () => {
    for (const type of ['range', 'renko'] as const) {
      const series = buildSeriesModel(type, swinging(30))
      // A candle that made two bars: the second sits 1 ms after the first.
      expect(series.times.slice(1).some((time, index) => time - series.times[index] === 1), type).toBe(true)
      const scale = new TimeScale()
      scale.setTimes(series.times)
      expect(scale.intervalMs, type).toBe(1)
    }
  })

  it('on range and Renko it counts down the timeframe’s bar, not the scale’s 1 ms', () => {
    vi.useFakeTimers()
    const candles = swinging(30)
    const forming = candles[candles.length - 1].time
    vi.setSystemTime(forming + 20_000)
    for (const type of ['range', 'renko'] as const) {
      const layer = new CandleLayer()
      layer.setChartType(type)
      layer.setCandles(candles)
      // Before: only the scale's length to go by, so it sat at 00:00.
      expect(drawTag(layer, 1, forming), type).toContain('00:00')
      layer.setBarIntervalMs(MINUTE)
      expect(drawTag(layer, 1, forming), type).toContain('00:40')
      vi.setSystemTime(forming + 21_000)
      expect(drawTag(layer, 1, forming), type).toContain('00:39')
      vi.setSystemTime(forming + 20_000)
      layer.destroy()
    }
  })
})

describe('the bar countdown while the market is closed', () => {
  it('goes while the market is closed, and comes back when it opens', () => {
    vi.useFakeTimers()
    // NVDA 15m at 01:25 UTC: the last bar opened at 00:45, and the market is shut.
    const last = T0 - 8 * 60 * MINUTE + 45 * MINUTE
    vi.setSystemTime(last + 40 * MINUTE)
    const layer = new CandleLayer()
    layer.setCandles([{ time: last, open: 112, high: 113, low: 111, close: 112, volume: 1 }])
    layer.setBarIntervalMs(15 * MINUTE)
    expect(drawTag(layer, 15 * MINUTE, last)).toContain('00:00')
    layer.setMarketOpen(false)
    expect(drawTag(layer, 15 * MINUTE, last)).not.toContain('00:00')
    expect(drawTag(layer, 15 * MINUTE, last)).toHaveLength(1)
    // Open again, or not known (crypto): the countdown is back.
    layer.setMarketOpen(true)
    expect(drawTag(layer, 15 * MINUTE, last)).toContain('00:00')
    layer.setMarketOpen(null)
    expect(drawTag(layer, 15 * MINUTE, last)).toContain('00:00')
    layer.destroy()
  })
})

describe('the previous day’s close', () => {
  const HOUR = 60 * MINUTE
  const DAY = 24 * HOUR
  const bar = (time: number, close: number): Candle => ({ time, open: close, high: close, low: close, close, volume: 1 })
  const frameFor = (intervalMs: number, offsetMs = 0) => ({ ts: { intervalMs } as TimeScale, sessionClock: { zone: 'test', offsetMs: () => offsetMs } })

  it('on intraday bars: the last close before the exchange’s day began', () => {
    const layer = new CandleLayer()
    const start = Date.UTC(2026, 9, 12, 20, 0, 0)
    // 20:00 to 03:00 UTC: the bars to 23:00 are the 12th's, the rest the 13th's.
    layer.setCandles(Array.from({ length: 8 }, (_, i) => bar(start + i * HOUR, 100 + i)))
    layer.setBarIntervalMs(HOUR)
    expect(layer.previousDayClose(frameFor(HOUR))).toBe(103)
    // An exchange five hours behind UTC: its day began at 05:00 UTC on the 12th, so nothing on screen closed the 11th.
    const behind = new CandleLayer()
    behind.setCandles(Array.from({ length: 8 }, (_, i) => bar(start + i * HOUR, 100 + i)))
    behind.setBarIntervalMs(HOUR)
    expect(behind.previousDayClose(frameFor(HOUR, -5 * HOUR))).toBeNull()
  })

  it('on daily bars it is the bar before the last; weekly bars have none', () => {
    const start = Date.UTC(2026, 9, 5)
    const daily = new CandleLayer()
    daily.setCandles([bar(start, 10), bar(start + DAY, 11), bar(start + 2 * DAY, 12)])
    daily.setBarIntervalMs(DAY)
    expect(daily.previousDayClose(frameFor(DAY))).toBe(11)
    const weekly = new CandleLayer()
    weekly.setCandles([bar(start, 10), bar(start + 7 * DAY, 11)])
    weekly.setBarIntervalMs(7 * DAY)
    expect(weekly.previousDayClose(frameFor(7 * DAY))).toBeNull()
  })
})

describe('box charts hold their size', () => {
  /** `count` bars from `start`, each a true range of `range`, around `close`. */
  const ranged = (start: number, count: number, range: number, close = 5000): Candle[] =>
    Array.from({ length: count }, (_, index) => ({ time: T0 + (start + index) * MINUTE, open: close, high: close + range / 2, low: close - range / 2, close, volume: 1 }))
  const sizeOf = (layer: CandleLayer): number | undefined => layer.boxInUse()?.box.size

  it('is worked out when the chart opens, and a live bar, or a wild run of them, never changes it', () => {
    const layer = new CandleLayer()
    layer.setChartType('renko')
    layer.setCandles(ranged(0, 60, 130))
    expect(sizeOf(layer)).toBe(200)
    // The next 30 bars are wild: the ATR of the latest bars would have stepped to 5,000.
    for (const candle of ranged(60, 30, 4000)) layer.updateLast(candle)
    expect(sizeOf(layer)).toBe(200)
    expect(layer.boxInUse()?.text).toBe('Renko [ATR(14), 200]')
  })

  it('loading older bars doesn’t move it either', () => {
    const layer = new CandleLayer()
    layer.setChartType('kagi')
    layer.setCandles(ranged(100, 60, 130))
    expect(sizeOf(layer)).toBe(200)
    expect(layer.prependCandles(ranged(0, 100, 4000))).toBe(100)
    expect(sizeOf(layer)).toBe(200)
  })

  it('is worked out again for a new market or interval (the chart cleared, then its bars)', () => {
    const layer = new CandleLayer()
    layer.setChartType('renko')
    layer.setCandles(ranged(0, 60, 130))
    expect(sizeOf(layer)).toBe(200)
    layer.setCandles([])
    layer.setCandles(ranged(0, 60, 1300))
    expect(sizeOf(layer)).toBe(2000)
  })

  it('a snapshot arriving again for the same chart (a reconnect) keeps it', () => {
    const layer = new CandleLayer()
    layer.setChartType('renko')
    layer.setCandles(ranged(0, 60, 130))
    layer.setCandles(ranged(0, 70, 1300))
    expect(sizeOf(layer)).toBe(200)
  })

  it('isn’t held while there are too few bars to work it out from: it follows them until there are', () => {
    const layer = new CandleLayer()
    layer.setChartType('renko')
    layer.setCandles(ranged(0, 6, 130))
    expect(sizeOf(layer)).toBe(200)
    for (const candle of ranged(6, 4, 1300)) layer.updateLast(candle)
    // Ten bars, four of them wild: the average of what there is.
    expect(sizeOf(layer)).toBeGreaterThan(200)
    const before = sizeOf(layer)
    // From the 15th bar on (more than the length), it's held.
    for (const candle of ranged(10, 10, 130)) layer.updateLast(candle)
    const held = sizeOf(layer)
    for (const candle of ranged(20, 20, 4000)) layer.updateLast(candle)
    expect(sizeOf(layer)).toBe(held)
    expect(before).not.toBeUndefined()
  })

  it('a change of settings re-bins at once: a fixed size, a longer ATR, a share of the price', () => {
    const layer = new CandleLayer()
    layer.setChartType('renko')
    layer.setCandles(ranged(0, 60, 130))
    const seen: Array<string | undefined> = []
    layer.onBoxChange(() => seen.push(layer.boxInUse()?.text))
    layer.setBoxSettings({ renko: { method: 'traditional', size: 100 } })
    expect(sizeOf(layer)).toBe(100)
    expect(layer.boxInUse()?.text).toBe('Renko [Traditional, 100]')
    layer.setBoxSettings({ renko: { method: 'percentage', percentage: 2 } })
    expect(sizeOf(layer)).toBe(100)
    layer.setBoxSettings({ renko: { method: 'percentage', percentage: 0.5 } })
    expect(sizeOf(layer)).toBe(25)
    layer.setBoxSettings({ renko: { atrLength: 30 } })
    expect(sizeOf(layer)).toBe(200)
    expect(seen).toEqual(['Renko [Traditional, 100]', 'Renko [2% LTP, 100]', 'Renko [0.5% LTP, 25]', 'Renko [ATR(30), 200]'])
    // The same settings again change nothing.
    layer.setBoxSettings({ renko: { atrLength: 30 } })
    expect(seen).toHaveLength(4)
  })

  it('a fixed size draws bricks of exactly that size', () => {
    const layer = new CandleLayer()
    layer.setChartType('renko')
    const rising = Array.from({ length: 40 }, (_, index) => ({ time: T0 + index * MINUTE, open: 5000 + index * 25, high: 5000 + index * 25 + 30, low: 5000 + index * 25 - 5, close: 5000 + index * 25 + 25, volume: 1 }))
    layer.setCandles(rising)
    layer.setBoxSettings({ renko: { method: 'traditional', size: 100 } })
    const bricks = (layer as unknown as { series: { candles: Candle[] } }).series.candles
    expect(bricks.length).toBeGreaterThan(5)
    for (const brick of bricks) expect(Math.abs(brick.close - brick.open)).toBeCloseTo(100, 9)
  })

  it('each type is sized when it opens, from the bars then; the legend follows the type', () => {
    const layer = new CandleLayer()
    layer.setCandles(ranged(0, 60, 130))
    expect(layer.boxInUse()).toBeNull()
    layer.setChartType('renko')
    expect(layer.boxInUse()?.text).toBe('Renko [ATR(14), 200]')
    for (const candle of ranged(60, 30, 4000)) layer.updateLast(candle)
    // Kagi opens now, on bars whose latest ATR is 4,000.
    layer.setChartType('kagi')
    expect(layer.boxInUse()?.text).toBe('Kagi [ATR(14), 5000]')
    layer.setChartType('pnf')
    layer.setBoxSettings({ pnf: { reversal: 5 } })
    expect(layer.boxInUse()?.text).toBe('PnF [ATR(14), 5000, 5]')
    layer.setChartType('candles')
    expect(layer.boxInUse()).toBeNull()
  })
})

describe('the price tag while live data isn’t live', () => {
  /** The fills and line colours the last price's tag, line and countdown are drawn with. */
  function drawnColours(layer: CandleLayer, candleColour: string, theme: Theme) {
    const fills: string[] = []
    const strokes: string[] = []
    const state: Record<string | symbol, unknown> = {}
    const ctx = new Proxy(state, {
      get: (target, key) => {
        if (key === 'fillRect') return () => { fills.push(String(target.fillStyle)) }
        if (key === 'stroke') return () => { strokes.push(String(target.strokeStyle)) }
        if (key === 'measureText') return (text: string) => ({ width: text.length * 6 })
        return key in target ? target[key] : () => undefined
      },
      set: (target, key, value) => { target[key] = value; return true },
    }) as unknown as CanvasRenderingContext2D
    const colors = THEMES[theme]
    const frame = {
      priceToY: () => 100, plotTop: 0, plotHeight: 300, plotWidth: 500, width: 564,
      colors: { crosshairTagBg: colors.crosshairTagBg, crosshairTagText: colors.crosshairTagText },
      ts: { intervalMs: MINUTE }, percentBaseline: null, settings: DEFAULT_CHART_SETTINGS,
    }
    layer.setBarIntervalMs(MINUTE)
    ;(layer as unknown as { drawLastPrice(...args: unknown[]): void }).drawLastPrice(ctx, frame, 112, T0, candleColour)
    return { tag: fills[0], countdown: fills[1], line: strokes[0], countdownBg: colors.crosshairTagBg }
  }

  for (const theme of ['light', 'dark', 'midnight'] as const) {
    for (const [name, candleColour] of [['an up candle', THEMES[theme].up], ['a down candle', THEMES[theme].down]] as const) {
      it(`${theme}, ${name}: the tag, its line and its countdown are the candle’s colour while live, grey while reconnecting, and back after`, () => {
        const layer = new CandleLayer()
        const grey = ensureContrast(STALE_TAG_COLOR, '#ffffff')
        const live = drawnColours(layer, candleColour, theme)
        expect(live.tag).toBe(ensureContrast(candleColour, '#ffffff'))
        expect(live.countdown).toBe(live.countdownBg)
        layer.setFeedStale(true)
        const stale = drawnColours(layer, candleColour, theme)
        expect(stale.tag).toBe(grey)
        expect(stale.countdown).toBe(grey)
        expect(stale.line).toBe(STALE_TAG_COLOR)
        // White text on the grey tag reads at AA.
        expect(contrastRatio(grey, '#ffffff')).toBeGreaterThanOrEqual(4.5)
        layer.setFeedStale(false)
        const back = drawnColours(layer, candleColour, theme)
        expect(back).toEqual(live)
        layer.destroy()
      })
    }
  }

  it('asks for a repaint when it changes, and not when it doesn’t', () => {
    const layer = new CandleLayer()
    let paints = 0
    layer.onNeedsPaint(() => { paints += 1 })
    layer.setFeedStale(true)
    layer.setFeedStale(true)
    layer.setFeedStale(false)
    layer.setFeedStale(false)
    expect(paints).toBe(2)
    layer.destroy()
  })
})

describe('letting go of far history', () => {
  const bars = (start: number, count: number): Candle[] =>
    Array.from({ length: count }, (_, index) => ({ time: T0 + (start + index) * MINUTE, open: 100, high: 101, low: 99, close: 100, volume: 1 }))

  it('drops the oldest bars and tells the surface the times it has left', () => {
    const layer = new CandleLayer()
    const told: number[][] = []
    layer.onTimesChange((times) => told.push(times))
    layer.setCandles(bars(0, 1_000))
    expect(layer.trimOldest(300)).toBe(300)
    expect(layer.data).toHaveLength(700)
    expect(layer.data[0].time).toBe(T0 + 300 * MINUTE)
    expect(layer.data.at(-1)!.time).toBe(T0 + 999 * MINUTE)
    expect(told.at(-1)).toHaveLength(700)
    expect(told.at(-1)![0]).toBe(T0 + 300 * MINUTE)
  })

  it('keeps at least one bar, and does nothing for nothing', () => {
    const layer = new CandleLayer()
    layer.setCandles(bars(0, 10))
    expect(layer.trimOldest(0)).toBe(0)
    expect(layer.trimOldest(-5)).toBe(0)
    expect(layer.trimOldest(Number.NaN)).toBe(0)
    expect(layer.trimOldest(1_000)).toBe(9)
    expect(layer.data).toHaveLength(1)
    expect(layer.data[0].time).toBe(T0 + 9 * MINUTE)
  })

  it('goes on taking live bars at the end, and loading the bars let go of again restores them', () => {
    const layer = new CandleLayer()
    const all = bars(0, 600)
    layer.setCandles(all)
    layer.trimOldest(200)
    expect(layer.updateLast(bars(600, 1)[0])).toBe('appended')
    expect(layer.data).toHaveLength(401)
    // Paged back in, the bars are as they were.
    expect(layer.prependCandles(all.slice(0, 200))).toBe(200)
    expect(layer.data.slice(0, 600)).toEqual(all)
  })

  it('hands out the same array through live bars and a new one after anything else, which is how the indicators tell a tick', () => {
    const layer = new CandleLayer()
    layer.setCandles(bars(0, 100))
    const first = layer.data
    layer.updateLast(bars(99, 1)[0])
    layer.updateLast(bars(100, 1)[0])
    expect(layer.data).toBe(first)
    layer.prependCandles(bars(-10, 10))
    const second = layer.data
    expect(second).not.toBe(first)
    layer.trimOldest(5)
    expect(layer.data).not.toBe(second)
    const third = layer.data
    layer.setCandles([...third])
    expect(layer.data).not.toBe(third)
  })

  it('a box chart goes on from what is left', () => {
    const layer = new CandleLayer()
    layer.setChartType('renko')
    layer.setCandles(Array.from({ length: 200 }, (_, index) => ({ time: T0 + index * MINUTE, open: 5000 + index * 30, high: 5000 + index * 30 + 40, low: 5000 + index * 30 - 5, close: 5000 + index * 30 + 30, volume: 1 })))
    const before = layer.times.length
    expect(before).toBeGreaterThan(20)
    layer.trimOldest(100)
    expect(layer.times.length).toBeGreaterThan(5)
    expect(layer.times.length).toBeLessThan(before)
  })
})

describe('a bar older than the last (a feed putting an ended bar right)', () => {
  const at = (minute: number, close = 100): Candle => ({ time: T0 + minute * MINUTE, open: 100, high: close + 1, low: 99, close, volume: 1 })

  it('replaces the bar of its time, goes in where its minute is missing, and is dropped when older than every bar', () => {
    const layer = new CandleLayer()
    layer.setCandles([at(0), at(1), at(3), at(4)])
    expect(layer.updateLast(at(1, 105))).toBe('replaced')
    expect(layer.data.map((bar) => bar.close)).toEqual([100, 105, 100, 100])
    expect(layer.updateLast(at(2, 102))).toBe('inserted')
    expect(layer.data.map((bar) => (bar.time - T0) / MINUTE)).toEqual([0, 1, 2, 3, 4])
    expect(layer.updateLast(at(-1))).toBe('stale')
    expect(layer.data).toHaveLength(5)
  })
})
