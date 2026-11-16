import { describe, expect, it } from 'vitest'
import type { Candle } from '../../core/types'
import { atr } from '../../indicators/scripting/stdlib/ta'
import type { SurfaceFrame } from '../../surface/types'
import { copyName, copyNamer } from '../drawing-names'
import type { BrushDrawing, Drawing, ElliottWaveDrawing, ForecastDrawing, PolylineDrawing, RegressionChannelDrawing, TrendLineDrawing } from '../types'
import { forgetFrames, lastFrame, layoutText, rememberFrame } from './annotation-shared'
import { brushTool } from './brush'
import { elliottImpulseTool } from './elliott-impulse'
import { forecastStatus } from './forecast'
import { polylineTool } from './polyline'
import { cachedRegression, computeRegression, regressionChannelTool } from './regression-channel'
import { averageTrueRange, ATR_WARMUP } from './smart-math'
import { frame, newLayer, renderContext, recordingContext } from './test-support'
import { trendLineTool } from './trend-line'

// Work the tools no longer repeat: maths over the whole history bounded or
// kept, text measured once, names counted once.

const MIN = 60_000
const T0 = Date.UTC(2026, 0, 1)

function history(count: number): Candle[] {
  const candles: Candle[] = []
  let price = 30_000
  for (let index = 0; index < count; index += 1) {
    const open = price
    price += Math.sin(index * 0.37) * 20 + Math.cos(index * 0.011) * 5
    candles.push({ time: T0 + index * MIN, open, high: Math.max(open, price) + 8 + (index % 5), low: Math.min(open, price) - 8, close: price, volume: 10 + (index % 97) })
  }
  return candles
}

/** `candles`, counting how many of them are read. */
function counted(candles: Candle[]): { candles: Candle[]; reads: () => number; reset: () => void } {
  let reads = 0
  const proxy = new Proxy(candles, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && /^\d+$/.test(prop)) reads += 1
      return Reflect.get(target, prop, receiver) as unknown
    },
  })
  return { candles: proxy, reads: () => reads, reset: () => { reads = 0 } }
}

const base = { lineColor: '#2962ff', lineOpacity: 1, lineWidth: 1, lineStyle: 'solid' as const, locked: false }

describe('the ATR a Sigma Tape reads', () => {
  const candles = history(20_000)
  const full = atr(candles.map((candle) => candle.high), candles.map((candle) => candle.low), candles.map((candle) => candle.close), 14)

  it('is the indicator’s, however long the history', () => {
    for (const index of [13, 14, 500, 1007, 1008, 1009, 5000, 19_999]) {
      const value = averageTrueRange(candles, index) as number
      expect(Math.abs(value - (full[index] as number)) / (full[index] as number), `at ${index}`).toBeLessThan(1e-12)
    }
    expect(averageTrueRange(candles, 12)).toBeNull()
    expect(averageTrueRange(candles, candles.length)).toBeNull()
    // Within the window it is the very same sum.
    expect(averageTrueRange(candles, 900)).toBe(full[900])
  })

  it('reads a bounded run of bars, not the history from its start', () => {
    const watched = counted(candles)
    averageTrueRange(watched.candles, 19_999)
    expect(watched.reads()).toBeLessThanOrEqual(14 * ATR_WARMUP + 1)
  })
})

describe('a forecast’s outcome', () => {
  const candles = history(50_000)
  const forecast = (from: number, to: number, toPrice: number): ForecastDrawing => ({
    ...base, id: 'f', kind: 'forecast', a: { time: candles[from].time, price: candles[from].close }, b: { time: candles[to].time, price: toPrice },
  })

  it('reads only the candles between its ends', () => {
    const watched = counted(candles)
    const drawing = forecast(49_000, 49_050, candles[49_000].close + 1e9)
    expect(forecastStatus(drawing, watched.candles)).toBe('failure')
    // Halving to find the start, the fifty between, and the last one.
    expect(watched.reads()).toBeLessThan(120)
  })

  it('is as it was', () => {
    const reached = forecast(100, 200, Math.max(...candles.slice(101, 201).map((candle) => candle.high)))
    expect(forecastStatus(reached, candles)).toBe('success')
    expect(forecastStatus(forecast(100, 200, 1e9), candles)).toBe('failure')
    expect(forecastStatus({ ...forecast(49_990, 49_999, 1e9), b: { time: candles[49_999].time + 10 * MIN, price: 1e9 } }, candles)).toBe('pending')
    expect(forecastStatus(forecast(200, 100, 1), candles)).toBe('pending')
    expect(forecastStatus(forecast(100, 200, 1), [])).toBe('pending')
    // The candle at a itself doesn't count; the one at b does.
    const flat: Candle[] = [0, 1, 2].map((index) => ({ time: index * MIN, open: 10, high: index === 0 ? 99 : 10, low: 10, close: 10, volume: 1 }))
    expect(forecastStatus({ ...base, id: 'g', kind: 'forecast', a: { time: 0, price: 10 }, b: { time: 2 * MIN, price: 50 } }, flat)).toBe('failure')
    flat[2] = { ...flat[2], high: 60 }
    expect(forecastStatus({ ...base, id: 'g', kind: 'forecast', a: { time: 0, price: 10 }, b: { time: 2 * MIN, price: 50 } }, flat)).toBe('success')
  })
})

describe('a regression channel’s fit', () => {
  const channel = (candles: Candle[], from: number, to: number): RegressionChannelDrawing => ({
    ...base, id: 'r', kind: 'regression-channel', a: { time: candles[from].time, price: 0 }, b: { time: candles[to].time, price: 0 },
  })

  it('is worked out once for drawing, handles and hit test', () => {
    const candles = history(5000)
    const watched = counted(candles)
    const drawing = channel(candles, 1000, 3000)
    const surface = { ...frame(), ...{} } as SurfaceFrame
    regressionChannelTool.render(recordingContext([]), surface, drawing, renderContext({ candles: watched.candles }))
    const first = watched.reads()
    expect(first).toBeGreaterThan(2000)
    watched.reset()
    regressionChannelTool.render(recordingContext([]), surface, drawing, renderContext({ candles: watched.candles }))
    regressionChannelTool.handles(drawing, surface, { candles: watched.candles })
    regressionChannelTool.hitTest(drawing, surface, 10, 10, { candles: watched.candles })
    expect(watched.reads()).toBeLessThan(200)
    expect(cachedRegression(drawing, candles)).toEqual(computeRegression(candles, drawing.a.time, drawing.b.time))
  })

  it('is worked out again when its ends, its source or its candles change', () => {
    const candles = history(5000)
    const drawing = channel(candles, 1000, 3000)
    const fit = cachedRegression(drawing, candles)
    expect(cachedRegression(drawing, candles)).toBe(fit)
    drawing.b = { time: candles[3500].time, price: 0 }
    expect(cachedRegression(drawing, candles)?.to).toBe(3500)
    drawing.source = 'high'
    expect(cachedRegression(drawing, candles)).toEqual(computeRegression(candles, drawing.a.time, drawing.b.time, 'high'))
    // Older bars loaded in front of it: every bar's number moves.
    const longer = [...history(100).map((candle) => ({ ...candle, time: candle.time - 100 * MIN })), ...candles]
    expect(cachedRegression(drawing, longer)?.from).toBe(1100)
  })

  it('a tick leaves a fit over older bars alone, and refits one that reaches the newest bar', () => {
    const candles = history(5000)
    const older = channel(candles, 1000, 3000)
    const live = { ...channel(candles, 4000, 4999), id: 'live' }
    const olderFit = cachedRegression(older, candles)
    const liveFit = cachedRegression(live, candles)
    const ticked = [...candles]
    ticked[4999] = { ...ticked[4999], close: ticked[4999].close + 500 }
    expect(cachedRegression(older, ticked)).toBe(olderFit)
    const refit = cachedRegression(live, ticked)
    expect(refit).not.toBe(liveFit)
    expect(refit).toEqual(computeRegression(ticked, live.a.time, live.b.time))
  })
})

describe('text laid out', () => {
  const style = { fontSize: 14, bold: false, italic: false }

  /** A canvas context in all but painting: it has a canvas, and counts what it measures. */
  function measuring(): { ctx: CanvasRenderingContext2D; count: () => number } {
    let count = 0
    const ctx = { canvas: {}, font: '', measureText: (text: string) => { count += 1; return { width: text.length * 8 } } }
    return { ctx: ctx as unknown as CanvasRenderingContext2D, count: () => count }
  }

  it('is measured once for the same text, font and width', () => {
    const { ctx, count } = measuring()
    const text = `kept ${Math.random()} one two three four five six seven eight nine ten`
    const first = layoutText(ctx, text, style, 120, 6)
    const measured = count()
    expect(measured).toBeGreaterThan(5)
    ctx.font = 'something else'
    const again = layoutText(ctx, text, style, 120, 6)
    expect(again).toBe(first)
    expect(count()).toBe(measured)
    // The font is still set for whoever paints next.
    expect(ctx.font).toBe(first.font)
    // Another width, size or text is another layout.
    expect(layoutText(ctx, text, style, 200, 6)).not.toBe(first)
    expect(layoutText(ctx, text, { ...style, fontSize: 20 }, 120, 6)).not.toBe(first)
    expect(layoutText(ctx, `${text}!`, style, 120, 6)).not.toBe(first)
    expect(count()).toBeGreaterThan(measured)
  })

  it('a hit test reads what was last measured, and an estimate never stands in for a measurement', () => {
    const text = `estimated ${Math.random()} then measured`
    const estimate = layoutText(null, text, style, 400, 6)
    expect(estimate.measured).toBe(false)
    const { ctx } = measuring()
    const measured = layoutText(ctx, text, style, 400, 6)
    expect(measured.measured).toBe(true)
    expect(measured.width).toBe(text.length * 8)
    expect(layoutText(null, text, style, 400, 6)).toBe(measured)
  })

  it('keeps the layouts used lately when many pass through', () => {
    const { ctx, count } = measuring()
    const kept = `in use ${Math.random()}`
    const first = layoutText(ctx, kept, style, 300, 6)
    for (let index = 0; index < 1500; index += 1) {
      layoutText(ctx, `passing ${index} ${Math.random()}`, style, 300, 6)
      // Painted every frame, as a drawing on screen is.
      if (index % 100 === 0) layoutText(ctx, kept, style, 300, 6)
    }
    const before = count()
    expect(layoutText(ctx, kept, style, 300, 6)).toBe(first)
    expect(count()).toBe(before)
  })
})

describe('the frame a drawing was last drawn in', () => {
  it('is kept for those drawn lately and dropped when asked', () => {
    const frames = Array.from({ length: 3 }, () => frame())
    rememberFrame('frame-a', frames[0])
    rememberFrame('frame-b', frames[1])
    expect(lastFrame('frame-a')).toBe(frames[0])
    rememberFrame('frame-a', frames[2])
    expect(lastFrame('frame-a')).toBe(frames[2])
    // Thousands of others pass through: the one drawn again each frame stays.
    for (let index = 0; index < 5000; index += 1) {
      rememberFrame(`passing-${index}`, frames[1])
      if (index % 500 === 0) rememberFrame('frame-a', frames[index % 1000 === 0 ? 0 : 2])
    }
    expect(lastFrame('frame-a')).not.toBeNull()
    expect(lastFrame('frame-b')).toBeNull()
    expect(lastFrame('passing-4999')).toBe(frames[1])
    forgetFrames(['frame-a', 'passing-4999'])
    expect(lastFrame('frame-a')).toBeNull()
    expect(lastFrame('passing-4999')).toBeNull()
  })

  it('goes when the last chart on its instrument closes', () => {
    const { layer, frame: surface } = newLayer()
    layer.setTool('note')
    layer.pointerDown(300, 300)
    const note = layer.getSelected() as Drawing
    layer.render(recordingContext([]), surface)
    expect(lastFrame(note.id)).not.toBeNull()
    layer.destroy()
    expect(lastFrame(note.id)).toBeNull()
  })
})

describe('naming many copies', () => {
  it('gives the names one at a time would', () => {
    const named = (kind: Drawing['kind'], name?: string): Pick<Drawing, 'kind' | 'name'> => ({ kind, name })
    const chart = [named('trend-line', 'Trend Line 4'), named('trend-line', 'Mine'), named('rectangle', 'Rectangle 2'), named('trend-line', 'Trend Line 9')]
    const copies = [named('trend-line', 'Trend Line 1'), named('rectangle', 'Rectangle 2'), named('trend-line', 'Support'), named('trend-line'), named('ellipse', 'Ellipse 7'), named('rectangle', 'Trend Line 3')]
    const expected: string[] = []
    const landed = [...chart]
    for (const copy of copies) {
      const name = copyName(copy, landed)
      expected.push(name)
      landed.push({ kind: copy.kind, name })
    }
    const next = copyNamer(chart)
    expect(copies.map((copy) => next(copy))).toEqual(expected)
    expect(expected).toEqual(['Trend Line 10', 'Rectangle 3', 'Support', 'Trend Line 11', 'Ellipse 1', 'Trend Line 3'])
  })

  it('names a thousand duplicates without reading the chart a thousand times', () => {
    const { layer } = newLayer()
    layer.setTool('trend-line')
    layer.pointerDown(200, 300)
    layer.pointerDown(400, 300)
    const first = layer.getSelected() as TrendLineDrawing
    layer.drawings = Array.from({ length: 1000 }, (_, index) => ({ ...JSON.parse(JSON.stringify(first)) as TrendLineDrawing, id: `line-${index}`, name: `Trend Line ${index + 1}` }))
    layer.selectIds(layer.drawingIds())
    layer.duplicateSelected()
    expect(layer.getDrawingCount()).toBe(2000)
    expect(layer.drawings.at(-1)?.name).toBe('Trend Line 2000')
    expect(new Set(layer.drawings.map((drawing) => drawing.name)).size).toBe(2000)
    layer.destroy()
  })
})

describe('the times a drawing’s paint lies between', () => {
  it('a plain line’s are its ends; an extended or lettered one has none', () => {
    const line: TrendLineDrawing = { ...base, id: 't', kind: 'trend-line', a: { time: 100, price: 1 }, b: { time: 50, price: 2 } }
    expect(trendLineTool.timeSpan?.(line)).toEqual([100, 50])
    expect(trendLineTool.timeSpan?.({ ...line, extendLeft: true })).toBeNull()
    expect(trendLineTool.timeSpan?.({ ...line, extendRight: true })).toBeNull()
    expect(trendLineTool.timeSpan?.({ ...line, text: 'a long note' } as TrendLineDrawing)).toBeNull()
    expect(trendLineTool.timeSpan?.({ ...line, text: '' } as TrendLineDrawing)).toEqual([100, 50])
  })

  it('a path’s and a wave’s are their earliest and latest points', () => {
    const points = [{ time: 40, price: 1 }, { time: 10, price: 2 }, { time: 90, price: 3 }, { time: 60, price: 4 }, { time: 70, price: 5 }, { time: 80, price: 6 }]
    const fill = { fillColor: '#000000', fillOpacity: 0.2, background: false }
    expect(brushTool.timeSpan?.({ ...base, ...fill, id: 'b', kind: 'brush', points } as BrushDrawing)).toEqual([10, 90])
    expect(polylineTool.timeSpan?.({ ...base, ...fill, id: 'p', kind: 'polyline', closed: false, points } as PolylineDrawing)).toEqual([10, 90])
    expect(elliottImpulseTool.timeSpan?.({ ...base, id: 'e', kind: 'elliott-impulse', degree: 'minor', points } as unknown as ElliottWaveDrawing as never)).toEqual([10, 90])
    expect(brushTool.timeSpan?.({ ...base, ...fill, id: 'b', kind: 'brush', points: [] } as BrushDrawing)).toBeNull()
  })
})

describe('a stroke drawn by hand', () => {
  it('keeps its points to the millisecond and ten figures', () => {
    const { layer } = newLayer()
    layer.setTool('brush')
    layer.pointerDown(100.3, 200.7)
    for (let step = 1; step <= 20; step += 1) layer.pointerMove(100.3 + step * 7.13, 200.7 + Math.sin(step) * 31.7)
    layer.pointerUp(260.11, 240.37)
    const stroke = layer.getSelected() as BrushDrawing
    expect(stroke.points.length).toBeGreaterThan(10)
    for (const point of stroke.points) {
      expect(Number.isInteger(point.time)).toBe(true)
      expect(point.price).toBe(Number(point.price.toPrecision(10)))
    }
    layer.destroy()
  })
})
