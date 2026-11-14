import type { Candle } from '../core/types'
import { atrBoxSize, boxSizeFloor, isBoxChartType, resolveBox, type ResolvedBox } from './box-settings'
import type { ChartType } from './chart-types'

export interface KagiPoint {
  time: number
  price: number
  direction: 'up' | 'down'
  strong: boolean
}

export interface PointFigureColumn {
  time: number
  low: number
  high: number
  direction: 'up' | 'down'
  boxSize: number
}

export interface SeriesModel {
  type: ChartType
  source: Candle[]
  candles: Candle[]
  times: number[]
  kagi: KagiPoint[]
  pointFigure: PointFigureColumn[]
  boxSize: number
  /** What a Renko, Range, Kagi, Point & Figure or Line break chart was built with; null for any other type. */
  box: ResolvedBox | null
  microBars: Candle[]
}

/**
 * The series a chart type draws from `source`. A box chart's size and the
 * rest come from `box` (the candle layer holds it, so it's worked out once);
 * without one they're the defaults, worked out from `source` here.
 */
export function buildSeriesModel(
  type: ChartType,
  source: readonly Candle[],
  footprintSource: readonly Candle[] = [],
  box?: ResolvedBox,
): SeriesModel {
  const raw = source.slice()
  const resolved = isBoxChartType(type) ? box ?? resolveBox(type, undefined, raw) : null
  const boxSize = resolved?.size ?? atrBoxSize(raw)
  if (type === 'heikin') return model(type, raw, heikinAshi(raw), boxSize, null)
  if (type === 'renko') return model(type, raw, renko(raw, boxSize), boxSize, resolved)
  if (type === 'linebreak') return model(type, raw, lineBreak(raw, resolved?.lines), boxSize, resolved)
  if (type === 'range') return model(type, raw, rangeBars(raw, boxSize), boxSize, resolved)
  if (type === 'kagi') {
    const kagi = kagiPoints(raw, boxSize)
    return {
      type,
      source: raw,
      candles: [],
      times: kagi.map((point) => point.time),
      kagi,
      pointFigure: [],
      boxSize,
      box: resolved,
      microBars: [],
    }
  }
  if (type === 'pnf') {
    const pointFigure = pointFigureColumns(raw, boxSize, resolved?.reversal)
    return {
      type,
      source: raw,
      candles: [],
      times: pointFigure.map((column) => column.time),
      kagi: [],
      pointFigure,
      boxSize,
      box: resolved,
      microBars: [],
    }
  }
  return model(type, raw, raw, boxSize, null, type === 'footprint' ? footprintSource.slice() : [])
}

function model(
  type: ChartType,
  source: Candle[],
  candles: Candle[],
  boxSize: number,
  box: ResolvedBox | null,
  microBars: Candle[] = [],
): SeriesModel {
  return {
    type,
    source,
    candles,
    times: candles.map((candle) => candle.time),
    kagi: [],
    pointFigure: [],
    boxSize,
    box,
    microBars,
  }
}

function heikinAshi(candles: readonly Candle[]): Candle[] {
  const out: Candle[] = []
  for (let i = 0; i < candles.length; i += 1) {
    const candle = candles[i]
    const close = (candle.open + candle.high + candle.low + candle.close) / 4
    const open = i === 0
      ? (candle.open + candle.close) / 2
      : (out[i - 1].open + out[i - 1].close) / 2
    out.push({
      ...candle,
      open,
      high: Math.max(candle.high, open, close),
      low: Math.min(candle.low, open, close),
      close,
    })
  }
  return out
}

/**
 * Standard Renko: a brick each time the close moves a box past the last
 * brick. Going on in its direction takes one box past its close; turning
 * takes one box past its open (two from its close), and the new brick starts
 * at that open, so bricks never sit on top of each other. Kept as the range
 * the last brick spans: an up brick starts at its top, a down brick at its
 * bottom, whichever way the last one went.
 */
/** At most this many bricks are kept (the newest), as Range keeps its bars. */
export const MAX_RENKO_BRICKS = 500_000

/**
 * The size the walks step by on `candles`: no smaller than the floor every box
 * size has (a hundred-thousandth of the first price, boxSizeFloor), so the
 * number of steps stays bounded. A size of 0, below 0, not a number, or so
 * small that `price + size === price` (Number.MIN_VALUE) would loop for ever
 * or for hours.
 */
function steppableSize(candles: readonly Candle[], size: number): number {
  const floor = boxSizeFloor(candles[0].close) || boxSizeFloor(Math.max(...candles.map((candle) => Math.abs(candle.high)))) || 1
  return Number.isFinite(size) && size > floor ? size : floor
}

export function renko(candles: readonly Candle[], rawSize: number, maxBricks = MAX_RENKO_BRICKS): Candle[] {
  if (candles.length === 0) return []
  const size = steppableSize(candles, rawSize)
  const out: Candle[] = []
  const base = Math.round(candles[0].close / size) * size
  let top = base
  let bottom = base
  let lastTime = candles[0].time - 1
  const push = (candle: Candle, open: number, close: number): void => {
    const time = uniqueTime(candle.time, lastTime)
    lastTime = time
    // Past the cap the oldest bricks go, in batches, so the chart still ends at the latest price.
    if (out.length >= maxBricks * 2) out.splice(0, out.length - maxBricks)
    out.push({
      time,
      open,
      high: Math.max(open, close),
      low: Math.min(open, close),
      close,
      volume: candle.volume,
      buyVolume: candle.buyVolume,
    })
  }
  for (const candle of candles) {
    for (;;) {
      if (candle.close >= top + size) {
        push(candle, top, top + size)
        bottom = top
        top += size
      } else if (candle.close <= bottom - size) {
        push(candle, bottom, bottom - size)
        top = bottom
        bottom -= size
      } else break
    }
  }
  if (out.length > maxBricks) out.splice(0, out.length - maxBricks)
  return out.length > 0 ? out : [{ ...candles[candles.length - 1] }]
}

export function lineBreak(candles: readonly Candle[], lineCount = 3): Candle[] {
  if (candles.length === 0) return []
  const first = candles[0]
  const out: Candle[] = [{ ...first, high: Math.max(first.open, first.close), low: Math.min(first.open, first.close) }]
  for (let i = 1; i < candles.length; i += 1) {
    const source = candles[i]
    const previous = out[out.length - 1]
    const recent = out.slice(-lineCount)
    const recentHigh = Math.max(...recent.map((line) => Math.max(line.open, line.close)))
    const recentLow = Math.min(...recent.map((line) => Math.min(line.open, line.close)))
    const previousUp = previous.close >= previous.open
    let next: Candle | null = null
    if (previousUp && source.close > previous.close) {
      next = lineFrom(source, previous.close, source.close)
    } else if (!previousUp && source.close < previous.close) {
      next = lineFrom(source, previous.close, source.close)
    } else if (previousUp && source.close < recentLow) {
      next = lineFrom(source, previous.open, source.close)
    } else if (!previousUp && source.close > recentHigh) {
      next = lineFrom(source, previous.open, source.close)
    }
    if (next) out.push(next)
  }
  return out
}

function lineFrom(source: Candle, open: number, close: number): Candle {
  return { ...source, open, high: Math.max(open, close), low: Math.min(open, close), close }
}

/**
 * Range bars: each bar spans exactly `size` from its low to its high, then
 * closes, and the next opens where it closed. Built from candles, so each
 * candle is walked as a path: open, low, high, close when it rose; open,
 * high, low, close when it fell. Volume goes with the distance travelled in
 * each bar. The last bar, still short of the size, is the one forming.
 *
 * At most the newest `maxBars` finished bars are kept (a tiny size over a
 * long, wild history can make millions): the oldest go, so the chart still
 * ends at the latest price.
 */
export const MAX_RANGE_BARS = 500_000

export function rangeBars(candles: readonly Candle[], rawSize: number, maxBars = MAX_RANGE_BARS): Candle[] {
  if (candles.length === 0) return []
  if (!(rawSize > 0)) return candles.map((candle) => ({ ...candle }))
  const size = steppableSize(candles, rawSize)
  const out: Candle[] = []
  let lastTime = candles[0].time - 1
  const first = candles[0].open
  let bar = { time: uniqueTime(candles[0].time, lastTime), open: first, high: first, low: first, volume: 0, buyVolume: 0 }
  lastTime = bar.time
  let price = first
  for (const candle of candles) {
    const rose = candle.close >= candle.open
    const path = rose ? [candle.open, candle.low, candle.high, candle.close] : [candle.open, candle.high, candle.low, candle.close]
    const length = Math.abs(path[1] - path[0]) + Math.abs(path[2] - path[1]) + Math.abs(path[3] - path[2])
    const perUnit = length > 0 ? candle.volume / length : 0
    const buyPerUnit = length > 0 ? (candle.buyVolume ?? candle.volume * 0.5) / length : 0
    if (length === 0) {
      bar.volume += candle.volume
      bar.buyVolume += candle.buyVolume ?? candle.volume * 0.5
    }
    // A gap from the previous candle's close: the path starts there.
    for (const target of [price === candle.open ? null : candle.open, ...path.slice(1)]) {
      if (target === null) continue
      while (price !== target) {
        const up = target > price
        // How far this bar can still go this way before its range is full.
        const edge = up ? bar.low + size : bar.high - size
        const reach = up ? Math.min(target, edge) : Math.max(target, edge)
        bar.volume += Math.abs(reach - price) * perUnit
        bar.buyVolume += Math.abs(reach - price) * buyPerUnit
        price = reach
        bar.high = Math.max(bar.high, price)
        bar.low = Math.min(bar.low, price)
        if (bar.high - bar.low >= size - size * 1e-9) {
          // A full bar always closes, or the walk would spin on a bar with
          // no room left. Past the cap the oldest bars go, in batches.
          if (out.length >= maxBars * 2) out.splice(0, out.length - maxBars)
          out.push({ time: bar.time, open: bar.open, high: bar.high, low: bar.low, close: price, volume: bar.volume, buyVolume: bar.buyVolume })
          const time = uniqueTime(candle.time, lastTime)
          lastTime = time
          bar = { time, open: price, high: price, low: price, volume: 0, buyVolume: 0 }
        }
      }
    }
  }
  if (out.length > maxBars) out.splice(0, out.length - maxBars)
  out.push({ time: bar.time, open: bar.open, high: bar.high, low: bar.low, close: price, volume: bar.volume, buyVolume: bar.buyVolume })
  return out
}

export function kagiPoints(candles: readonly Candle[], reversal: number): KagiPoint[] {
  if (candles.length === 0) return []
  const points: KagiPoint[] = []
  let direction: 'up' | 'down' | null = null
  let extreme = candles[0].close
  let previousSwingHigh = extreme
  let previousSwingLow = extreme
  points.push({ time: candles[0].time, price: extreme, direction: 'up', strong: false })
  for (let i = 1; i < candles.length; i += 1) {
    const candle = candles[i]
    const price = candle.close
    if (direction === null) {
      if (price >= extreme + reversal) direction = 'up'
      else if (price <= extreme - reversal) direction = 'down'
      else continue
      extreme = price
      points.push({
        time: uniqueTime(candle.time, points[points.length - 1].time),
        price,
        direction,
        strong: direction === 'up' ? price > previousSwingHigh : false,
      })
      continue
    }
    if (direction === 'up') {
      if (price > extreme) {
        extreme = price
        const last = points[points.length - 1]
        last.price = price
        last.time = uniqueTime(candle.time, points.length > 1 ? points[points.length - 2].time : last.time - 1)
        last.strong = last.strong || price > previousSwingHigh
      } else if (price <= extreme - reversal) {
        previousSwingHigh = extreme
        direction = 'down'
        extreme = price
        points.push({
          time: uniqueTime(candle.time, points[points.length - 1].time),
          price,
          direction,
          strong: false,
        })
      }
    } else if (price < extreme) {
      extreme = price
      const last = points[points.length - 1]
      last.price = price
      last.time = uniqueTime(candle.time, points.length > 1 ? points[points.length - 2].time : last.time - 1)
      if (price < previousSwingLow) last.strong = false
    } else if (price >= extreme + reversal) {
      previousSwingLow = extreme
      direction = 'up'
      extreme = price
      points.push({
        time: uniqueTime(candle.time, points[points.length - 1].time),
        price,
        direction,
        strong: price > previousSwingHigh,
      })
    }
  }
  return points
}

/** Point & Figure columns of `rawBoxSize` boxes; a move back of `reversalBoxes` boxes starts the next column. */
export function pointFigureColumns(candles: readonly Candle[], rawBoxSize: number, reversalBoxes = 3): PointFigureColumn[] {
  if (candles.length === 0) return []
  const boxSize = Math.max(rawBoxSize, candles[0].close * 0.00001)
  const out: PointFigureColumn[] = []
  let direction: 'up' | 'down' | null = null
  let high = Math.round(candles[0].close / boxSize) * boxSize
  let low = high
  for (const candle of candles) {
    if (direction === null) {
      if (candle.high >= high + boxSize) {
        direction = 'up'
        high += Math.floor((candle.high - high) / boxSize) * boxSize
      } else if (candle.low <= low - boxSize) {
        direction = 'down'
        low -= Math.floor((low - candle.low) / boxSize) * boxSize
      } else continue
      out.push({ time: candle.time, low, high, direction, boxSize })
      continue
    }
    const current = out[out.length - 1]
    if (direction === 'up') {
      if (candle.high >= current.high + boxSize) {
        current.high += Math.floor((candle.high - current.high) / boxSize) * boxSize
      }
      if (candle.low <= current.high - reversalBoxes * boxSize) {
        direction = 'down'
        high = current.high - boxSize
        low = high - Math.floor((high - candle.low) / boxSize) * boxSize
        out.push({ time: uniqueTime(candle.time, current.time), low, high, direction, boxSize })
      }
    } else {
      if (candle.low <= current.low - boxSize) {
        current.low -= Math.floor((current.low - candle.low) / boxSize) * boxSize
      }
      if (candle.high >= current.low + reversalBoxes * boxSize) {
        direction = 'up'
        low = current.low + boxSize
        high = low + Math.floor((candle.high - low) / boxSize) * boxSize
        out.push({ time: uniqueTime(candle.time, current.time), low, high, direction, boxSize })
      }
    }
  }
  return out.length > 0
    ? out
    : [{ time: candles[candles.length - 1].time, low, high, direction: 'up', boxSize }]
}

function uniqueTime(time: number, previous: number): number {
  return time > previous ? time : previous + 1
}
