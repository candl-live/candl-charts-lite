import type { Candle } from '../core/types'
import { boxSizeFloor } from './box-settings'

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

/**
 * A chart type's walk over the candles, one at a time. It can be marked before
 * the candle still forming and taken back there, so a live price walks that
 * one candle again and not the whole history; carried on that way it makes
 * what a walk from the first candle would.
 */
export interface SeriesWalk<Row> {
  /** What the walk has made so far: the same array throughout. */
  readonly rows: Row[]
  feed(candle: Candle): void
  /** Brings `rows` up to date with the candles fed (a walk may leave its forming row off while it's fed). */
  settle(): void
  /** Where the walk stands now. Calling what this returns takes the walk back here, as often as needed. */
  mark(): () => void
  /** Whether carrying on from here still gives what a walk from the start would. */
  resumable(): boolean
  /** The rows as the chart draws them. Nothing is fed after this. */
  finish(last: Candle): Row[]
}

/** At most this many bricks are kept (the newest), as Range keeps its bars. */
export const MAX_RENKO_BRICKS = 500_000

/**
 * The size the walks step by on `candles`: no smaller than the floor every box
 * size has (a hundred-thousandth of the first price, boxSizeFloor), so the
 * number of steps stays bounded. A size of 0, below 0, not a number, or so
 * small that `price + size === price` (Number.MIN_VALUE) would loop for ever
 * or for hours.
 */
export function steppableSize(candles: readonly Candle[], size: number): number {
  const floor = boxSizeFloor(candles[0].close) || boxSizeFloor(highestMagnitude(candles)) || 1
  return Number.isFinite(size) && size > floor ? size : floor
}

/** Whether `steppableSize` rests on the first candle alone, so later candles can't change it. */
export function sizeRestsOnFirst(candles: readonly Candle[]): boolean {
  return candles.length > 0 && boxSizeFloor(candles[0].close) > 0
}

function highestMagnitude(candles: readonly Candle[]): number {
  let highest = -Infinity
  for (const candle of candles) {
    const magnitude = Math.abs(candle.high)
    // As Math.max over them all: one that isn't a number makes the answer not one.
    if (Number.isNaN(magnitude)) return NaN
    if (magnitude > highest) highest = magnitude
  }
  return highest
}

/**
 * Standard Renko: a brick each time the close moves a box past the last
 * brick. Going on in its direction takes one box past its close; turning
 * takes one box past its open (two from its close), and the new brick starts
 * at that open, so bricks never sit on top of each other. Kept as the range
 * the last brick spans: an up brick starts at its top, a down brick at its
 * bottom, whichever way the last one went.
 */
export function renkoWalk(first: Candle, size: number, maxBricks = MAX_RENKO_BRICKS): SeriesWalk<Candle> {
  const rows: Candle[] = []
  const base = Math.round(first.close / size) * size
  let top = base
  let bottom = base
  let lastTime = first.time - 1
  let trimmed = false
  const push = (candle: Candle, open: number, close: number): void => {
    const time = uniqueTime(candle.time, lastTime)
    lastTime = time
    // Past the cap the oldest bricks go, in batches, so the chart still ends at the latest price.
    if (rows.length >= maxBricks * 2) {
      rows.splice(0, rows.length - maxBricks)
      trimmed = true
    }
    rows.push({
      time,
      open,
      high: Math.max(open, close),
      low: Math.min(open, close),
      close,
      volume: candle.volume,
      buyVolume: candle.buyVolume,
    })
  }
  const feed = (candle: Candle): void => {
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
  feed(first)
  return {
    rows,
    feed,
    settle: () => undefined,
    mark: () => {
      const saved = { top, bottom, lastTime, length: rows.length }
      return () => {
        top = saved.top
        bottom = saved.bottom
        lastTime = saved.lastTime
        rows.length = saved.length
      }
    },
    resumable: () => !trimmed && rows.length > 0 && rows.length <= maxBricks,
    finish: (last) => {
      if (rows.length > maxBricks) rows.splice(0, rows.length - maxBricks)
      return rows.length > 0 ? rows : [{ ...last }]
    },
  }
}

export function renko(candles: readonly Candle[], rawSize: number, maxBricks = MAX_RENKO_BRICKS): Candle[] {
  if (candles.length === 0) return []
  return walked(renkoWalk(candles[0], steppableSize(candles, rawSize), maxBricks), candles)
}

/** Line break: a new line when the close goes past the last line, or back past the last `lineCount` of them. */
export function lineBreakWalk(first: Candle, lineCount = 3): SeriesWalk<Candle> {
  const rows: Candle[] = [{ ...first, high: Math.max(first.open, first.close), low: Math.min(first.open, first.close) }]
  const count = Math.trunc(lineCount)
  const feed = (source: Candle): void => {
    const previous = rows[rows.length - 1]
    let recentHigh = -Infinity
    let recentLow = Infinity
    for (let i = count > 0 ? Math.max(0, rows.length - count) : 0; i < rows.length; i += 1) {
      const line = rows[i]
      recentHigh = Math.max(recentHigh, line.open, line.close)
      recentLow = Math.min(recentLow, line.open, line.close)
    }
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
    if (next) rows.push(next)
  }
  return {
    rows,
    feed,
    settle: () => undefined,
    mark: () => {
      const length = rows.length
      return () => {
        rows.length = length
      }
    },
    resumable: () => true,
    finish: () => rows,
  }
}

export function lineBreak(candles: readonly Candle[], lineCount = 3): Candle[] {
  if (candles.length === 0) return []
  return walked(lineBreakWalk(candles[0], lineCount), candles)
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

export function rangeWalk(first: Candle, size: number, maxBars = MAX_RANGE_BARS): SeriesWalk<Candle> {
  const rows: Candle[] = []
  let lastTime = first.time - 1
  let bar = { time: uniqueTime(first.time, lastTime), open: first.open, high: first.open, low: first.open, volume: 0, buyVolume: 0 }
  lastTime = bar.time
  let price = first.open
  let trimmed = false
  // The bar still forming is the last row between candles, and comes off while one is walked.
  let sealed = false
  const seal = (): void => {
    rows.push({ time: bar.time, open: bar.open, high: bar.high, low: bar.low, close: price, volume: bar.volume, buyVolume: bar.buyVolume })
    sealed = true
  }
  const unseal = (): void => {
    if (!sealed) return
    rows.pop()
    sealed = false
  }
  const travel = (candle: Candle, target: number, perUnit: number, buyPerUnit: number): void => {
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
        if (rows.length >= maxBars * 2) {
          rows.splice(0, rows.length - maxBars)
          trimmed = true
        }
        rows.push({ time: bar.time, open: bar.open, high: bar.high, low: bar.low, close: price, volume: bar.volume, buyVolume: bar.buyVolume })
        const time = uniqueTime(candle.time, lastTime)
        lastTime = time
        bar = { time, open: price, high: price, low: price, volume: 0, buyVolume: 0 }
      }
    }
  }
  const feed = (candle: Candle): void => {
    unseal()
    const rose = candle.close >= candle.open
    const second = rose ? candle.low : candle.high
    const third = rose ? candle.high : candle.low
    const length = Math.abs(second - candle.open) + Math.abs(third - second) + Math.abs(candle.close - third)
    const perUnit = length > 0 ? candle.volume / length : 0
    const buyPerUnit = length > 0 ? (candle.buyVolume ?? candle.volume * 0.5) / length : 0
    if (length === 0) {
      bar.volume += candle.volume
      bar.buyVolume += candle.buyVolume ?? candle.volume * 0.5
    }
    // A gap from the previous candle's close: the path starts there.
    if (price !== candle.open) travel(candle, candle.open, perUnit, buyPerUnit)
    travel(candle, second, perUnit, buyPerUnit)
    travel(candle, third, perUnit, buyPerUnit)
    travel(candle, candle.close, perUnit, buyPerUnit)
  }
  feed(first)
  return {
    rows,
    feed,
    settle: () => {
      if (!sealed) seal()
    },
    mark: () => {
      const saved = { bar: { ...bar }, price, lastTime, length: sealed ? rows.length - 1 : rows.length }
      return () => {
        rows.length = saved.length
        sealed = false
        bar = { ...saved.bar }
        price = saved.price
        lastTime = saved.lastTime
      }
    },
    resumable: () => !trimmed && rows.length - (sealed ? 1 : 0) <= maxBars,
    finish: () => {
      unseal()
      if (rows.length > maxBars) rows.splice(0, rows.length - maxBars)
      seal()
      return rows
    },
  }
}

export function rangeBars(candles: readonly Candle[], rawSize: number, maxBars = MAX_RANGE_BARS): Candle[] {
  if (candles.length === 0) return []
  if (!(rawSize > 0)) return candles.map((candle) => ({ ...candle }))
  return walked(rangeWalk(candles[0], steppableSize(candles, rawSize), maxBars), candles)
}

/** Kagi: the line carries on while the close goes its way, and turns when it comes back by `reversal`. */
export function kagiWalk(first: Candle, reversal: number): SeriesWalk<KagiPoint> {
  let direction: 'up' | 'down' | null = null
  let extreme = first.close
  let previousSwingHigh = extreme
  let previousSwingLow = extreme
  const rows: KagiPoint[] = [{ time: first.time, price: extreme, direction: 'up', strong: false }]
  const feed = (candle: Candle): void => {
    const price = candle.close
    if (direction === null) {
      if (price >= extreme + reversal) direction = 'up'
      else if (price <= extreme - reversal) direction = 'down'
      else return
      extreme = price
      rows.push({
        time: uniqueTime(candle.time, rows[rows.length - 1].time),
        price,
        direction,
        strong: direction === 'up' ? price > previousSwingHigh : false,
      })
      return
    }
    if (direction === 'up') {
      if (price > extreme) {
        extreme = price
        const last = rows[rows.length - 1]
        last.price = price
        last.time = uniqueTime(candle.time, rows.length > 1 ? rows[rows.length - 2].time : last.time - 1)
        last.strong = last.strong || price > previousSwingHigh
      } else if (price <= extreme - reversal) {
        previousSwingHigh = extreme
        direction = 'down'
        extreme = price
        rows.push({
          time: uniqueTime(candle.time, rows[rows.length - 1].time),
          price,
          direction,
          strong: false,
        })
      }
    } else if (price < extreme) {
      extreme = price
      const last = rows[rows.length - 1]
      last.price = price
      last.time = uniqueTime(candle.time, rows.length > 1 ? rows[rows.length - 2].time : last.time - 1)
      if (price < previousSwingLow) last.strong = false
    } else if (price >= extreme + reversal) {
      previousSwingLow = extreme
      direction = 'up'
      extreme = price
      rows.push({
        time: uniqueTime(candle.time, rows[rows.length - 1].time),
        price,
        direction,
        strong: price > previousSwingHigh,
      })
    }
  }
  return {
    rows,
    feed,
    settle: () => undefined,
    mark: () => {
      const saved = { direction, extreme, previousSwingHigh, previousSwingLow, length: rows.length, last: { ...rows[rows.length - 1] } }
      return () => {
        direction = saved.direction
        extreme = saved.extreme
        previousSwingHigh = saved.previousSwingHigh
        previousSwingLow = saved.previousSwingLow
        rows.length = saved.length
        // The walk moves its last point in place: back to how it was.
        rows[saved.length - 1] = { ...saved.last }
      }
    },
    resumable: () => true,
    finish: () => rows,
  }
}

export function kagiPoints(candles: readonly Candle[], reversal: number): KagiPoint[] {
  if (candles.length === 0) return []
  return walked(kagiWalk(candles[0], reversal), candles)
}

/** Point & Figure columns of `rawBoxSize` boxes; a move back of `reversalBoxes` boxes starts the next column. */
export function pointFigureWalk(first: Candle, rawBoxSize: number, reversalBoxes = 3): SeriesWalk<PointFigureColumn> {
  const boxSize = Math.max(rawBoxSize, first.close * 0.00001)
  const rows: PointFigureColumn[] = []
  let direction: 'up' | 'down' | null = null
  let high = Math.round(first.close / boxSize) * boxSize
  let low = high
  const feed = (candle: Candle): void => {
    if (direction === null) {
      if (candle.high >= high + boxSize) {
        direction = 'up'
        high += Math.floor((candle.high - high) / boxSize) * boxSize
      } else if (candle.low <= low - boxSize) {
        direction = 'down'
        low -= Math.floor((low - candle.low) / boxSize) * boxSize
      } else return
      rows.push({ time: candle.time, low, high, direction, boxSize })
      return
    }
    const current = rows[rows.length - 1]
    if (direction === 'up') {
      if (candle.high >= current.high + boxSize) {
        current.high += Math.floor((candle.high - current.high) / boxSize) * boxSize
      }
      if (candle.low <= current.high - reversalBoxes * boxSize) {
        direction = 'down'
        high = current.high - boxSize
        low = high - Math.floor((high - candle.low) / boxSize) * boxSize
        rows.push({ time: uniqueTime(candle.time, current.time), low, high, direction, boxSize })
      }
    } else {
      if (candle.low <= current.low - boxSize) {
        current.low -= Math.floor((current.low - candle.low) / boxSize) * boxSize
      }
      if (candle.high >= current.low + reversalBoxes * boxSize) {
        direction = 'up'
        low = current.low + boxSize
        high = low + Math.floor((candle.high - low) / boxSize) * boxSize
        rows.push({ time: uniqueTime(candle.time, current.time), low, high, direction, boxSize })
      }
    }
  }
  feed(first)
  return {
    rows,
    feed,
    settle: () => undefined,
    mark: () => {
      const saved = { direction, high, low, length: rows.length, last: rows.length > 0 ? { ...rows[rows.length - 1] } : null }
      return () => {
        direction = saved.direction
        high = saved.high
        low = saved.low
        rows.length = saved.length
        // The walk grows its last column in place: back to how it was.
        if (saved.last) rows[saved.length - 1] = { ...saved.last }
      }
    },
    resumable: () => rows.length > 0,
    finish: (last) => (rows.length > 0 ? rows : [{ time: last.time, low, high, direction: 'up', boxSize }]),
  }
}

export function pointFigureColumns(candles: readonly Candle[], rawBoxSize: number, reversalBoxes = 3): PointFigureColumn[] {
  if (candles.length === 0) return []
  return walked(pointFigureWalk(candles[0], rawBoxSize, reversalBoxes), candles)
}

/** A walk begun on the first candle, taken over the rest. */
function walked<Row>(walk: SeriesWalk<Row>, candles: readonly Candle[]): Row[] {
  for (let i = 1; i < candles.length; i += 1) walk.feed(candles[i])
  return walk.finish(candles[candles.length - 1])
}

function uniqueTime(time: number, previous: number): number {
  return time > previous ? time : previous + 1
}

/** One Heikin Ashi bar: from its candle and the Heikin Ashi bar before it (none for the first). */
export function heikinBar(candle: Candle, previous: Candle | undefined): Candle {
  const close = (candle.open + candle.high + candle.low + candle.close) / 4
  const open = previous ? (previous.open + previous.close) / 2 : (candle.open + candle.close) / 2
  return {
    ...candle,
    open,
    high: Math.max(candle.high, open, close),
    low: Math.min(candle.low, open, close),
    close,
  }
}

export function heikinAshi(candles: readonly Candle[]): Candle[] {
  const out: Candle[] = []
  for (let i = 0; i < candles.length; i += 1) out.push(heikinBar(candles[i], out[i - 1]))
  return out
}
