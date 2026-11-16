import type { Candle } from '../../core/types'
import type { DrawingPoint, VwapBandsMode, VwapSource } from '../types'
import { atr } from '../../indicators/scripting/stdlib/ta'
import { nearestCandleIndex } from './shared'

// The maths the data-reading tools draw from: pure functions of the candles,
// no canvas, so each can be tested on its own. A chart can hold 50,000
// candles, so every one is a single pass, and the tools cache what they get
// (see smart-shared.ts).

/** The first candle at or after `time` (candles.length when none is). */
export function lowerBound(candles: readonly Candle[], time: number): number {
  let low = 0
  let high = candles.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (candles[middle].time < time) low = middle + 1
    else high = middle
  }
  return low
}

export interface AnchoredVwap {
  /** The anchor candle's index; vwap[k] and sigma[k] are candle start + k's. */
  start: number
  vwap: Float64Array
  /** Volume-weighted standard deviation of the source about the VWAP (all
   *  zero when computed without it, for percentage bands). */
  sigma: Float64Array
}

/** The price a VWAP averages, per candle (the usual Source). */
export function sourcePrice(candle: Candle, source: VwapSource): number {
  switch (source) {
    case 'open': return candle.open
    case 'high': return candle.high
    case 'low': return candle.low
    case 'close': return candle.close
    case 'hl2': return (candle.high + candle.low) / 2
    case 'ohlc4': return (candle.open + candle.high + candle.low + candle.close) / 4
    case 'hlcc4': return (candle.high + candle.low + candle.close + candle.close) / 4
    case 'hlc3': return (candle.high + candle.low + candle.close) / 3
  }
}

/**
 * The VWAP of `source` (typical price (high + low + close) / 3 by default)
 * from the candle nearest `anchorTime` to the newest, with its volume-weighted
 * σ at each candle unless `withSigma` is false. Before any volume trades it's
 * the plain mean of the source, with no σ.
 */
export function anchoredVwap(candles: readonly Candle[], anchorTime: number, source: VwapSource = 'hlc3', withSigma = true): AnchoredVwap | null {
  if (candles.length === 0) return null
  const start = nearestCandleIndex(candles, anchorTime)
  const count = candles.length - start
  const vwap = new Float64Array(count)
  const sigma = new Float64Array(count)
  let priceVolume = 0
  let priceSquaredVolume = 0
  let volume = 0
  let priceSum = 0
  for (let k = 0; k < count; k += 1) {
    const candle = candles[start + k]
    const typical = sourcePrice(candle, source)
    const weight = candle.volume > 0 ? candle.volume : 0
    priceVolume += typical * weight
    priceSquaredVolume += typical * typical * weight
    volume += weight
    priceSum += typical
    if (volume > 0) {
      const mean = priceVolume / volume
      vwap[k] = mean
      sigma[k] = withSigma ? Math.sqrt(Math.max(0, priceSquaredVolume / volume - mean * mean)) : 0
    } else {
      vwap[k] = priceSum / (k + 1)
      sigma[k] = 0
    }
  }
  return { start, vwap, sigma }
}

/** A band's line at candle k: `multiplier` σ from the VWAP, or `multiplier`
 *  percent of it (the usual Bands calculation mode). `side` is +1 or −1. */
export function vwapBand(series: AnchoredVwap, k: number, mode: VwapBandsMode, multiplier: number, side: 1 | -1): number {
  const vwap = series.vwap[k]
  return mode === 'percentage'
    ? vwap + side * vwap * multiplier * 0.01
    : vwap + side * multiplier * series.sigma[k]
}

/** A Smart Level's zone: `heightPercent` of `price` tall, centred on it. */
export function smartLevelZone(price: number, heightPercent: number): { low: number; high: number } {
  const half = (Math.abs(price) * heightPercent) / 200
  return { low: price - half, high: price + half }
}

/** Bars without a touch that must pass before the next touch counts again. */
export const TOUCH_GAP = 3

/**
 * How many separate times price came into [low, high]: a candle touches when
 * its range overlaps the zone, and touches fewer than TOUCH_GAP quiet bars
 * apart count as one.
 */
export function countTouches(candles: readonly Candle[], low: number, high: number): number {
  let touches = 0
  let lastTouch = -1 - TOUCH_GAP
  for (let index = 0; index < candles.length; index += 1) {
    const candle = candles[index]
    if (candle.low <= high && candle.high >= low) {
      if (index - lastTouch - 1 >= TOUCH_GAP) touches += 1
      lastTouch = index
    }
  }
  return touches
}

export const PROFILE_ROWS = 24
/** Most rows a profile splits into (a row size too small for the box stops here). */
export const MAX_PROFILE_ROWS = 500

export interface VolumeProfile {
  /** Volume per price row, row 0 at the bottom (`low`). */
  rows: Float64Array
  /** Its part traded on rising candles (close ≥ open) and on falling ones. */
  up: Float64Array
  down: Float64Array
  low: number
  rowHeight: number
  /** The busiest row's volume, and that row (the point of control; −1: no volume). */
  max: number
  poc: number
  total: number
}

/**
 * The rows a box from `low` to `high` splits into (the usual Rows
 * layout): `count` rows across it, or rows `size` tall from its bottom (the
 * top one may run past `high`), at most MAX_PROFILE_ROWS (past that, the box
 * is split that many ways). A size that isn't positive falls back to `count`.
 */
export function profileRows(low: number, high: number, layout: 'count' | 'size', count: number, size: number): { rowCount: number; rowHeight?: number } {
  const byCount = { rowCount: Math.max(1, Math.min(MAX_PROFILE_ROWS, Math.round(count))) }
  if (layout !== 'size' || !(size > 0) || !(high > low)) return byCount
  const rows = Math.ceil((high - low) / size - 1e-9)
  if (rows > MAX_PROFILE_ROWS) return { rowCount: MAX_PROFILE_ROWS }
  return { rowCount: Math.max(1, rows), rowHeight: size }
}

/**
 * Volume by price over the candles from `fromTime` to `toTime`, in
 * `rowCount` rows up from `low`, each `rowHeight` tall (absent: splitting
 * `low`–`high` evenly). Each candle's volume spreads evenly over its range,
 * and the part inside the box lands in the rows it covers; a candle with no
 * range puts it all in its close's row. A rising candle's volume (close ≥
 * open) counts as up volume, a falling one's as down: candles don't say who
 * traded, so this is the bar-direction approximation.
 */
export function volumeProfile(
  candles: readonly Candle[],
  fromTime: number,
  toTime: number,
  low: number,
  high: number,
  rowCount = PROFILE_ROWS,
  rowHeightOverride?: number,
): VolumeProfile {
  const rows = new Float64Array(rowCount)
  const up = new Float64Array(rowCount)
  const down = new Float64Array(rowCount)
  const rowHeight = high > low
    ? (rowHeightOverride !== undefined && rowHeightOverride > 0 ? rowHeightOverride : (high - low) / rowCount)
    : 0
  let total = 0
  const clampRow = (row: number): number => Math.max(0, Math.min(rowCount - 1, row))
  if (rowHeight > 0) {
    const last = lowerBound(candles, toTime + 1) - 1
    for (let index = lowerBound(candles, fromTime); index <= last; index += 1) {
      const candle = candles[index]
      if (!(candle.volume > 0)) continue
      const side = candle.close >= candle.open ? up : down
      const from = Math.max(candle.low, low)
      const to = Math.min(candle.high, high)
      if (to < from) continue
      const range = candle.high - candle.low
      if (range <= 0) {
        const row = clampRow(Math.floor((candle.close - low) / rowHeight))
        rows[row] += candle.volume
        side[row] += candle.volume
        total += candle.volume
        continue
      }
      const firstRow = clampRow(Math.floor((from - low) / rowHeight))
      const lastRow = clampRow(Math.ceil((to - low) / rowHeight) - 1)
      for (let row = firstRow; row <= lastRow; row += 1) {
        const rowLow = low + row * rowHeight
        const overlap = Math.min(to, rowLow + rowHeight) - Math.max(from, rowLow)
        if (overlap <= 0) continue
        const share = candle.volume * (overlap / range)
        rows[row] += share
        side[row] += share
        total += share
      }
    }
  }
  let max = 0
  let poc = -1
  for (let row = 0; row < rowCount; row += 1) {
    if (rows[row] > max) {
      max = rows[row]
      poc = row
    }
  }
  return { rows, up, down, low, rowHeight, max, poc, total }
}

/**
 * The value area: the rows around the point of control that hold `percent`
 * of the volume. From the POC it takes the busier of the next row up and the
 * next row down (up on a tie), a row at a time, until the rows taken hold
 * that share. Null without volume.
 */
export function valueArea(rows: ArrayLike<number>, poc: number, percent: number): { from: number; to: number } | null {
  if (poc < 0 || poc >= rows.length) return null
  let total = 0
  for (let row = 0; row < rows.length; row += 1) total += rows[row]
  const target = (total * Math.max(0, Math.min(100, percent))) / 100
  let from = poc
  let to = poc
  let held = rows[poc]
  while (held < target && (from > 0 || to < rows.length - 1)) {
    const above = to < rows.length - 1 ? rows[to + 1] : -1
    const below = from > 0 ? rows[from - 1] : -1
    if (above >= below) {
      to += 1
      held += above
    } else {
      from -= 1
      held += below
    }
  }
  return { from, to }
}

/**
 * The ATR indicator's value at `index`: Wilder's average (RMA) of the true range
 * over `period` bars, from the first candle, as ta.atr works it out, so the tape
 * and the indicator agree. Null before the indicator has one.
 */
export function averageTrueRange(candles: readonly Candle[], index: number, period = 14): number | null {
  if (index < period - 1 || index >= candles.length) return null
  // Wilder's average forgets: a bar ATR_WARMUP periods back weighs under one
  // part in 10^30 of the value, so the bars before it change nothing a
  // number can show. Starting there keeps this about a thousand bars' work
  // however long the history is.
  const from = Math.max(0, index + 1 - period * ATR_WARMUP)
  const upTo = candles.slice(from, index + 1)
  return atr(upTo.map((candle) => candle.high), upTo.map((candle) => candle.low), upTo.map((candle) => candle.close), period)[index - from] ?? null
}

/** How many periods of bars before `index` the ATR is worked out from (see averageTrueRange). */
export const ATR_WARMUP = 72

/** Fewest n-bar moves the history must have for σ and a percentile to mean anything. */
export const MIN_MOVES = 30

/** How many of the latest n-bar moves σ and the percentile are measured over, however much history is loaded. */
export const SIGMA_MOVES = 1000

/**
 * The latest SIGMA_MOVES n-bar close-to-close moves in the history, in percent:
 * their standard deviation (σ), and the share of them (0–100) no bigger than
 * `percent`. Null under MIN_MOVES moves.
 */
export function barMoveStats(candles: readonly Candle[], bars: number, percent: number): { sigma: number; percentile: number } | null {
  if (bars < 1) return null
  const size = Math.abs(percent)
  let count = 0
  let sum = 0
  let sumOfSquares = 0
  let atOrBelow = 0
  // A fixed window, so loading older bars doesn't change the reading.
  for (let index = Math.max(0, candles.length - bars - SIGMA_MOVES); index + bars < candles.length; index += 1) {
    const from = candles[index].close
    if (!(from > 0)) continue
    const move = (candles[index + bars].close / from - 1) * 100
    count += 1
    sum += move
    sumOfSquares += move * move
    if (Math.abs(move) <= size) atOrBelow += 1
  }
  if (count < MIN_MOVES) return null
  const mean = sum / count
  return {
    sigma: Math.sqrt(Math.max(0, sumOfSquares / count - mean * mean)),
    percentile: Math.round((100 * atOrBelow) / count),
  }
}

export interface SigmaTapeStats {
  bars: number
  /** a → b in percent of a. */
  percent: number
  /** The move in σ of the latest SIGMA_MOVES moves over as many bars (signed); null: too little history. */
  sigmas: number | null
  /** The move in ATR(14)s (the indicator's RMA) at its later end; null: too little history. */
  atrs: number | null
  /** Where the move's size ranks among the latest SIGMA_MOVES moves over as many bars (0–100). */
  percentile: number | null
}

/** What the Sigma Tape reads off the move from a to b. */
export function sigmaTapeStats(candles: readonly Candle[], a: DrawingPoint, b: DrawingPoint): SigmaTapeStats {
  const percent = Math.abs(a.price) > 0 ? ((b.price - a.price) / Math.abs(a.price)) * 100 : 0
  if (candles.length === 0) return { bars: 0, percent, sigmas: null, atrs: null, percentile: null }
  const aIndex = nearestCandleIndex(candles, a.time)
  const bIndex = nearestCandleIndex(candles, b.time)
  const bars = Math.abs(bIndex - aIndex)
  const atr = averageTrueRange(candles, Math.max(aIndex, bIndex))
  const moves = barMoveStats(candles, bars, percent)
  return {
    bars,
    percent,
    sigmas: moves && moves.sigma > 0 ? percent / moves.sigma : null,
    atrs: atr !== null && atr > 0 ? Math.abs(b.price - a.price) / atr : null,
    percentile: moves ? moves.percentile : null,
  }
}
