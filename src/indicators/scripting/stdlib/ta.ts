/**
 * `ta.*` — the one math library every indicator runs on: built-in scripts
 * and user scripts alike.
 *
 * Names follow the usual `ta` namespace so indicators port line for
 * line. Conventions:
 * - Every series function returns an array aligned 1:1 with its input, `null`
 *   where no value exists yet.
 * - Inputs may be plain arrays (with nulls) or Float64Array columns (NaN = na).
 * - **No reset on gaps**: a null input yields a null output,
 *   and a recursive smoother (EMA/RMA) keeps its state across the gap.
 * - Pure: no DOM, no globals, no side effects.
 */

import { SortedWindow, dense } from './windows'

export type Series = ArrayLike<number | null | undefined>
export type Out = (number | null)[]

export function na(value: unknown): boolean {
  return typeof value !== 'number' || !Number.isFinite(value)
}

function at(src: Series, index: number): number | null {
  const value = src[index]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function length(raw: number): number {
  return Math.max(1, Math.floor(Number(raw) || 1))
}

function empty(n: number): Out {
  return new Array<number | null>(n).fill(null)
}

/** Replace na values with `replacement` (default 0). */
export function nz(src: Series, replacement = 0): number[] {
  const out = new Array<number>(src.length)
  for (let i = 0; i < src.length; i++) out[i] = at(src, i) ?? replacement
  return out
}

/**
 * Windows up to this long are worked out fresh on every bar instead of from running totals, whose residue made
 * sma(close, 2) of two equal closes differ from them, so a crossover fired on equal values. Longer windows keep
 * running totals (one value in, one out a bar), and are worked out fresh again every `period` bars and at the
 * first whole window after a gap, so what a total has drifted by never outlives two windows.
 */
const FRESH_SUM_MAX = 32

/**
 * The sum of the trailing `period` values over `divisor`, on each bar whose whole window has values (null
 * elsewhere): what the simple average and the rolling sum both are.
 */
function windowSums(src: Series, period: number, divisor: number): Out {
  const x = dense(src)
  const n = x.length
  const out = empty(n)
  let run = 0
  let total = 0
  let sinceFresh = 0
  for (let i = 0; i < n; i++) {
    const v = x[i]
    if (v !== v) {
      run = 0
      continue
    }
    run += 1
    if (run < period) continue
    if (period <= FRESH_SUM_MAX || run === period || sinceFresh >= period) {
      total = 0
      for (let j = i - period + 1; j <= i; j++) total += x[j]
      sinceFresh = 0
    } else {
      total += v - x[i - period]
      sinceFresh += 1
    }
    out[i] = total / divisor
  }
  return out
}

/** Simple moving average. Null unless the whole trailing window is valid. */
export function sma(src: Series, len: number): Out {
  const period = length(len)
  return windowSums(src, period, period)
}

/** Recursive smoother seeded with the SMA of the first `period` valid values. */
function smoothed(src: Series, period: number, alpha: number): Out {
  const out = empty(src.length)
  let prev: number | null = null
  let seedSum = 0
  let seedCount = 0
  for (let i = 0; i < src.length; i++) {
    const v = at(src, i)
    if (v === null) continue
    if (prev !== null) {
      prev += (v - prev) * alpha
      out[i] = prev
    } else {
      seedSum += v
      seedCount++
      if (seedCount === period) {
        prev = seedSum / period
        out[i] = prev
      }
    }
  }
  return out
}

/** Exponential moving average, alpha = 2 / (len + 1). */
export function ema(src: Series, len: number): Out {
  const period = length(len)
  return smoothed(src, period, 2 / (period + 1))
}

/** Wilder's moving average (RMA / SMMA), alpha = 1 / len. Used by RSI, ATR, ADX. */
export function rma(src: Series, len: number): Out {
  const period = length(len)
  return smoothed(src, period, 1 / period)
}

/** Linearly weighted moving average (weights 1..len, newest heaviest). */
export function wma(src: Series, len: number): Out {
  const period = length(len)
  const x = dense(src)
  const n = x.length
  const out = empty(n)
  const weightSum = (period * (period + 1)) / 2
  let run = 0
  let weighted = 0
  let total = 0
  let sinceFresh = 0
  for (let i = 0; i < n; i++) {
    const v = x[i]
    if (v !== v) {
      run = 0
      continue
    }
    run += 1
    if (run < period) continue
    if (period <= FRESH_SUM_MAX || run === period || sinceFresh >= period) {
      weighted = 0
      total = 0
      for (let j = 0; j < period; j++) {
        const w = x[i - period + 1 + j]
        weighted += w * (j + 1)
        total += w
      }
      sinceFresh = 0
    } else {
      // Every value of the window before weighs one less, and the new one weighs `period`.
      weighted += period * v - total
      total += v - x[i - period]
      sinceFresh += 1
    }
    out[i] = weighted / weightSum
  }
  return out
}

/** Hull moving average: WMA(2·WMA(len/2) − WMA(len), √len). */
export function hma(src: Series, len: number): Out {
  const period = length(len)
  const half = wma(src, Math.max(1, Math.floor(period / 2)))
  const full = wma(src, period)
  const raw = empty(src.length)
  for (let i = 0; i < src.length; i++) {
    const h = half[i]
    const f = full[i]
    if (h !== null && f !== null) raw[i] = 2 * h - f
  }
  return wma(raw, Math.max(1, Math.floor(Math.sqrt(period))))
}

/** Population standard deviation of the trailing window (ta.stdev default). */
export function stdev(src: Series, len: number): Out {
  const period = length(len)
  if (period > FRESH_SUM_MAX) return rollingStdev(src, period)
  const x = dense(src)
  const mean = sma(x, period)
  const out = empty(x.length)
  let same = 0
  for (let i = 0; i < x.length; i++) {
    same = i > 0 && x[i] === x[i - 1] ? same + 1 : 1
    const m = mean[i]
    if (m === null) continue
    // One value repeated has no deviation; its average can be a rounding away from it, which would leave one.
    if (same >= period) {
      out[i] = 0
      continue
    }
    let sumSq = 0
    for (let j = i - period + 1; j <= i; j++) {
      const d = x[j] - m
      sumSq += d * d
    }
    out[i] = Math.sqrt(sumSq / period)
  }
  return out
}

/**
 * The same over a long window, from running totals: of each value's distance from a value near the window (the
 * newest when the totals were last worked out fresh), and of that distance squared. Measured from there the
 * totals are small numbers, so their difference keeps its digits. A window of one value repeated is exactly 0.
 */
function rollingStdev(src: Series, period: number): Out {
  const x = dense(src)
  const n = x.length
  const out = empty(n)
  let run = 0
  let same = 0
  let previous = Number.NaN
  let near = 0
  let sum = 0
  let sumSq = 0
  let sinceFresh = 0
  for (let i = 0; i < n; i++) {
    const v = x[i]
    if (v !== v) {
      run = 0
      same = 0
      previous = Number.NaN
      continue
    }
    run += 1
    same = v === previous ? same + 1 : 1
    previous = v
    if (run < period) continue
    if (run === period || sinceFresh >= period) {
      near = v
      sum = 0
      sumSq = 0
      for (let j = i - period + 1; j <= i; j++) {
        const d = x[j] - near
        sum += d
        sumSq += d * d
      }
      sinceFresh = 0
    } else {
      const d = v - near
      const gone = x[i - period] - near
      sum += d - gone
      sumSq += d * d - gone * gone
      sinceFresh += 1
    }
    const variance = (sumSq - (sum * sum) / period) / period
    out[i] = same >= period || !(variance > 0) ? 0 : Math.sqrt(variance)
  }
  return out
}

/**
 * Rolling max/min with a monotonic deque: O(n) whatever the window length
 * (Bollinger BandWidth's 125-bar windows over 50k bars made the naive scan the
 * slowest thing in the library). Null unless the whole window is valid.
 */
function extreme(src: Series, len: number, max: boolean): Out {
  const period = length(len)
  const out = empty(src.length)
  const deque = new Int32Array(src.length)
  let head = 0
  let tail = 0
  let lastNull = -1
  for (let i = 0; i < src.length; i++) {
    const v = at(src, i)
    if (v === null) {
      lastNull = i
      head = tail = 0
      continue
    }
    while (tail > head) {
      const back = at(src, deque[tail - 1]) as number
      if (max ? back <= v : back >= v) tail--
      else break
    }
    deque[tail++] = i
    while (deque[head] <= i - period) head++
    if (i - lastNull >= period) out[i] = at(src, deque[head])
  }
  return out
}

/** Highest value over the trailing window. */
export function highest(src: Series, len: number): Out {
  return extreme(src, len, true)
}

/** Lowest value over the trailing window. */
export function lowest(src: Series, len: number): Out {
  return extreme(src, len, false)
}

/** src − src[len bars ago]. */
export function change(src: Series, len = 1): Out {
  const offset = length(len)
  const out = empty(src.length)
  for (let i = offset; i < src.length; i++) {
    const v = at(src, i)
    const p = at(src, i - offset)
    if (v !== null && p !== null) out[i] = v - p
  }
  return out
}

/**
 * Relative Strength Index (Wilder): gains and losses of close-to-close changes,
 * each RMA-smoothed; RSI = 100 − 100 / (1 + avgGain / avgLoss). As in
 * the usual built-in RSI, a window with no losses reads 100 (even when
 * there were no gains either) and one with no gains reads 0.
 */
export function rsi(src: Series, len: number): Out {
  const n = src.length
  const gains = empty(n)
  const losses = empty(n)
  for (let i = 1; i < n; i++) {
    const v = at(src, i)
    const p = at(src, i - 1)
    if (v === null || p === null) continue
    const d = v - p
    gains[i] = d > 0 ? d : 0
    losses[i] = d < 0 ? -d : 0
  }
  const avgGain = rma(gains, len)
  const avgLoss = rma(losses, len)
  const out = empty(n)
  for (let i = 0; i < n; i++) {
    const g = avgGain[i]
    const l = avgLoss[i]
    if (g === null || l === null) continue
    out[i] = l === 0 ? 100 : g === 0 ? 0 : 100 - 100 / (1 + g / l)
  }
  return out
}

/** True range. The first bar (no previous close) is high − low. */
export function tr(high: Series, low: Series, close: Series): Out {
  const out = empty(high.length)
  for (let i = 0; i < high.length; i++) {
    const h = at(high, i)
    const l = at(low, i)
    if (h === null || l === null) continue
    const pc = i > 0 ? at(close, i - 1) : null
    out[i] = pc === null ? h - l : Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc))
  }
  return out
}

/** Average true range: RMA of the true range. */
export function atr(high: Series, low: Series, close: Series, len: number): Out {
  return rma(tr(high, low, close), len)
}

/**
 * Rolling sum over the trailing window. Null unless the whole window is valid.
 * Short windows (FRESH_SUM_MAX) are added up fresh; longer ones are a sliding
 * sum (O(n)), like math.sum, so after values leave the window it can
 * hold floating-point residue rather than an exact 0.
 */
export function sum(src: Series, len: number): Out {
  return windowSums(src, length(len), 1)
}

/** Cumulative sum from the first bar; na values add nothing. */
export function cum(src: Series): number[] {
  const out = new Array<number>(src.length)
  let acc = 0
  for (let i = 0; i < src.length; i++) {
    acc += at(src, i) ?? 0
    out[i] = acc
  }
  return out
}

/** Mean absolute deviation from the window's SMA (ta.dev; CCI uses it). */
export function dev(src: Series, len: number): Out {
  const period = length(len)
  const x = dense(src)
  const mean = sma(x, period)
  const out = empty(x.length)
  for (let i = period - 1; i < x.length; i++) {
    const m = mean[i]
    if (m === null) continue
    let acc = 0
    for (let j = i - period + 1; j <= i; j++) acc += Math.abs(x[j] - m)
    out[i] = acc / period
  }
  return out
}

/** Percent change vs `len` bars ago: 100 × (src − src[len]) / src[len]. Null on a zero base. */
export function roc(src: Series, len: number): Out {
  const offset = length(len)
  const out = empty(src.length)
  for (let i = offset; i < src.length; i++) {
    const v = at(src, i)
    const base = at(src, i - offset)
    if (v !== null && base !== null && base !== 0) out[i] = ((v - base) / base) * 100
  }
  return out
}

/** Momentum: src − src[len] (ta.mom). */
export function mom(src: Series, len: number): Out {
  return change(src, len)
}

/** Double EMA: 2·ema − ema(ema). */
export function dema(src: Series, len: number): Out {
  const e1 = ema(src, len)
  const e2 = ema(e1, len)
  return e1.map((v, i) => (v === null || e2[i] === null ? null : 2 * v - (e2[i] as number)))
}

/** Triple EMA: 3·e1 − 3·e2 + e3. */
export function tema(src: Series, len: number): Out {
  const e1 = ema(src, len)
  const e2 = ema(e1, len)
  const e3 = ema(e2, len)
  return e1.map((v, i) => (v === null || e2[i] === null || e3[i] === null ? null : 3 * v - 3 * (e2[i] as number) + (e3[i] as number)))
}

/**
 * Arnaud Legoux MA (ta.alma): Gaussian weights centred at
 * m = offset·(len − 1) with width s = len / sigma; weight i applies to the
 * value (len − 1 − i) bars ago, so offset 0.85 leans toward recent bars.
 */
export function alma(src: Series, len: number, offset = 0.85, sigma = 6): Out {
  const period = length(len)
  const m = offset * (period - 1)
  const s = period / sigma
  const weights = Array.from({ length: period }, (_, i) => Math.exp(-((i - m) ** 2) / (2 * s * s)))
  const norm = weights.reduce((a, b) => a + b, 0)
  const x = dense(src)
  const out = empty(x.length)
  let run = 0
  for (let t = 0; t < x.length; t++) {
    if (x[t] !== x[t]) {
      run = 0
      continue
    }
    run += 1
    if (run < period) continue
    let acc = 0
    const first = t - (period - 1)
    for (let i = 0; i < period; i++) acc += x[first + i] * weights[i]
    out[t] = acc / norm
  }
  return out
}

/** Volume-weighted MA: sma(src·vol) / sma(vol). */
export function vwma(src: Series, vol: Series, len: number): Out {
  const pv = empty(src.length)
  for (let i = 0; i < src.length; i++) {
    const s = at(src, i)
    const v = at(vol, i)
    if (s !== null && v !== null) pv[i] = s * v
  }
  const num = sma(pv, len)
  const den = sma(vol, len)
  return num.map((n, i) => (n === null || den[i] === null || den[i] === 0 ? null : n / (den[i] as number)))
}

/**
 * Linear regression (ta.linreg): the least-squares line through the
 * last `len` values, evaluated `offset` bars before the newest.
 */
export function linreg(src: Series, len: number, offset = 0): Out {
  const period = length(len)
  const x = dense(src)
  const n = x.length
  const out = empty(n)
  const sumX = (period * (period - 1)) / 2
  const sumXX = ((period - 1) * period * (2 * period - 1)) / 6
  const denom = period * sumXX - sumX * sumX
  // A long window keeps running totals of the values measured from one near them (see rollingStdev): the line through
  // them is the same line, that much lower.
  const rolling = period > FRESH_SUM_MAX
  let run = 0
  let near = 0
  let sumY = 0
  let sumXY = 0
  let sinceFresh = 0
  for (let t = 0; t < n; t++) {
    const v = x[t]
    if (v !== v) {
      run = 0
      continue
    }
    run += 1
    if (run < period) continue
    if (!rolling || run === period || sinceFresh >= period) {
      near = rolling ? v : 0
      sumY = 0
      sumXY = 0
      for (let k = 0; k < period; k++) {
        const y = x[t - period + 1 + k] - near
        sumY += y
        sumXY += k * y
      }
      sinceFresh = 0
    } else {
      // Every value of the window before moves one place down, and the new one takes the last place.
      const gone = x[t - period] - near
      const y = v - near
      sumXY += gone - sumY + (period - 1) * y
      sumY += y - gone
      sinceFresh += 1
    }
    const slope = denom === 0 ? 0 : (period * sumXY - sumX * sumY) / denom
    const intercept = (sumY - slope * sumX) / period
    out[t] = near + intercept + slope * (period - 1 - offset)
  }
  return out
}

/** Median of the trailing window. */
export function median(src: Series, len: number): Out {
  const period = length(len)
  const mid = period >> 1
  const odd = period % 2 === 1
  return overSortedWindows(src, period, (window) => (odd ? window.at(mid) : (window.at(mid - 1) + window.at(mid)) / 2))
}

/**
 * The value at a percentile of the trailing window by nearest rank (ta.percentile_nearest_rank): the smallest
 * value with at least `percentage` percent of the window at or below it, always one of the window's own values.
 */
export function percentile_nearest_rank(src: Series, len: number, percentage: number): Out {
  const period = length(len)
  const share = Math.max(0, Math.min(100, Number(percentage) || 0))
  const rank = Math.min(period, Math.max(1, Math.ceil((share / 100) * period)))
  return overSortedWindows(src, period, (window) => window.at(rank - 1))
}

/** `read` of each whole trailing window, its values kept in order as it slides (null where the window has a gap). */
function overSortedWindows(src: Series, period: number, read: (window: SortedWindow) => number): Out {
  const x = dense(src)
  const out = empty(x.length)
  const window = new SortedWindow(period)
  let run = 0
  for (let t = 0; t < x.length; t++) {
    const v = x[t]
    if (v !== v) {
      run = 0
      window.clear()
      continue
    }
    run += 1
    if (run > period) window.remove(x[t - period])
    window.insert(v)
    if (run >= period) out[t] = read(window)
  }
  return out
}

/** Symmetrically weighted MA over 4 bars, weights 1-2-2-1 (ta.swma). */
export function swma(src: Series): Out {
  const out = empty(src.length)
  for (let t = 3; t < src.length; t++) {
    const a = at(src, t - 3)
    const b = at(src, t - 2)
    const c = at(src, t - 1)
    const d = at(src, t)
    if (a !== null && b !== null && c !== null && d !== null) out[t] = (a + 2 * b + 2 * c + d) / 6
  }
  return out
}

/** Stochastic: 100·(src − lowest low) / (highest high − lowest low); na on a flat window . */
export function stoch(src: Series, high: Series, low: Series, len: number): Out {
  const hh = highest(high, len)
  const ll = lowest(low, len)
  const out = empty(src.length)
  for (let i = 0; i < src.length; i++) {
    const h = hh[i]
    const l = ll[i]
    const v = at(src, i)
    if (h === null || l === null || v === null || h === l) continue
    out[i] = (100 * (v - l)) / (h - l)
  }
  return out
}

/** Where the window's extreme is, with the same deque as `extreme`: a value equal to an older one takes its place, so on a tie the most recent bar wins. */
function extremeBars(src: Series, len: number, max: boolean): Out {
  const period = length(len)
  const x = dense(src)
  const n = x.length
  const out = empty(n)
  const deque = new Int32Array(n)
  let head = 0
  let tail = 0
  let lastGap = -1
  for (let t = 0; t < n; t++) {
    const v = x[t]
    if (v !== v) {
      lastGap = t
      head = tail = 0
      continue
    }
    while (tail > head) {
      const back = x[deque[tail - 1]]
      if (max ? back <= v : back >= v) tail--
      else break
    }
    deque[tail++] = t
    while (deque[head] <= t - period) head++
    if (t - lastGap >= period) out[t] = -(t - deque[head])
  }
  return out
}

/** Offset (≤ 0) to the highest value in the window (ta.highestbars). Ties go to the most recent bar. */
export function highestbars(src: Series, len: number): Out {
  return extremeBars(src, len, true)
}

/** Offset (≤ 0) to the lowest value in the window (ta.lowestbars). Ties go to the most recent bar. */
export function lowestbars(src: Series, len: number): Out {
  return extremeBars(src, len, false)
}

/** Bars since `cond` was last true; null before it first was. */
export function barssince(cond: ArrayLike<unknown>): Out {
  const out = empty(cond.length)
  let last = -1
  for (let i = 0; i < cond.length; i++) {
    if (cond[i]) last = i
    if (last >= 0) out[i] = i - last
  }
  return out
}

/** a crosses above b on this bar. */
export function crossover(a: Series, b: Series): boolean[] {
  return Array.from({ length: a.length }, (_, i) => {
    if (i === 0) return false
    const a0 = at(a, i), b0 = at(b, i), a1 = at(a, i - 1), b1 = at(b, i - 1)
    return a0 !== null && b0 !== null && a1 !== null && b1 !== null && a0 > b0 && a1 <= b1
  })
}

/** a crosses below b on this bar. */
export function crossunder(a: Series, b: Series): boolean[] {
  return Array.from({ length: a.length }, (_, i) => {
    if (i === 0) return false
    const a0 = at(a, i), b0 = at(b, i), a1 = at(a, i - 1), b1 = at(b, i - 1)
    return a0 !== null && b0 !== null && a1 !== null && b1 !== null && a0 < b0 && a1 >= b1
  })
}

/**
 * Percent rank (ta.percentrank): the percentage of the previous `len`
 * values that are less than or equal to the current one.
 */
export function percentrank(src: Series, len: number): Out {
  const period = length(len)
  const x = dense(src)
  const out = empty(x.length)
  const window = new SortedWindow(period)
  for (let t = 0; t < x.length; t++) {
    const v = x[t]
    if (v !== v) {
      window.clear()
      continue
    }
    // The window holds the values before this one, as many as there are since the last gap, `period` at most.
    if (window.size === period) {
      out[t] = (100 * window.countAtMost(v)) / period
      window.remove(x[t - period])
    }
    window.insert(v)
  }
  return out
}

/** Pearson correlation of a and b over the trailing window. */
export function correlation(a: Series, b: Series, len: number): Out {
  const period = length(len)
  const x = dense(a)
  const y = dense(b)
  const n = x.length
  const out = empty(n)
  // Both series are measured from a value near them (see rollingStdev), which keeps the digits their own size would
  // cost; a long window keeps running totals of them.
  const rolling = period > FRESH_SUM_MAX
  let run = 0
  let sameA = 0
  let sameB = 0
  let nearA = 0
  let nearB = 0
  let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0
  let sinceFresh = 0
  for (let t = 0; t < n; t++) {
    const p = x[t]
    const q = t < y.length ? y[t] : Number.NaN
    if (p !== p || q !== q) {
      run = 0
      sameA = sameB = 0
      continue
    }
    run += 1
    sameA = run > 1 && p === x[t - 1] ? sameA + 1 : 1
    sameB = run > 1 && q === y[t - 1] ? sameB + 1 : 1
    if (run < period) continue
    if (!rolling || run === period || sinceFresh >= period) {
      nearA = p
      nearB = q
      sa = sb = saa = sbb = sab = 0
      for (let j = t - period + 1; j <= t; j++) {
        const da = x[j] - nearA
        const db = y[j] - nearB
        sa += da; sb += db; saa += da * da; sbb += db * db; sab += da * db
      }
      sinceFresh = 0
    } else {
      const da = p - nearA
      const db = q - nearB
      const ga = x[t - period] - nearA
      const gb = y[t - period] - nearB
      sa += da - ga; sb += db - gb; saa += da * da - ga * ga; sbb += db * db - gb * gb; sab += da * db - ga * gb
      sinceFresh += 1
    }
    const cov = sab / period - (sa / period) * (sb / period)
    const va = saa / period - (sa / period) ** 2
    const vb = sbb / period - (sb / period) ** 2
    // A series that didn't move over the window moves with nothing: 0, whatever rounding leaves of its sums.
    if (sameA >= period || sameB >= period) out[t] = 0
    else out[t] = va <= 0 || vb <= 0 ? null : cov / Math.sqrt(va * vb)
  }
  return out
}

/** Commodity Channel Index: (src − sma) / (0.015 · mean deviation); null on a window with no deviation. */
export function cci(src: Series, len: number): Out {
  const mean = sma(src, len)
  const md = dev(src, len)
  return mean.map((m, i) => {
    const d = md[i]
    const v = at(src, i)
    return m === null || d === null || v === null || d === 0 ? null : (v - m) / (0.015 * d)
  })
}

/** Chande Momentum Oscillator: 100·(Σup − Σdown)/(Σup + Σdown) of the changes over len. */
export function cmo(src: Series, len: number): Out {
  const d = change(src, 1)
  const up = d.map((v) => (v === null ? null : Math.max(v, 0)))
  const dn = d.map((v) => (v === null ? null : Math.max(-v, 0)))
  const su = sum(up, len)
  const sd = sum(dn, len)
  return su.map((u, i) => {
    const w = sd[i]
    return u === null || w === null || u + w === 0 ? null : (100 * (u - w)) / (u + w)
  })
}

/** True strength index (ta.tsi, range −1…1): double-smoothed momentum over double-smoothed |momentum|. */
export function tsi(src: Series, short: number, long: number): Out {
  const d = change(src, 1)
  const num = ema(ema(d, long), short)
  const den = ema(ema(d.map((v) => (v === null ? null : Math.abs(v))), long), short)
  return num.map((n, i) => (n === null || den[i] === null || den[i] === 0 ? null : n / (den[i] as number)))
}

/** Rising: src has gone up on every one of the last `len` bars. */
export function rising(src: Series, len: number): boolean[] {
  return movedEveryBar(src, length(len), true)
}

/** Falling: src has gone down on every one of the last `len` bars. */
export function falling(src: Series, len: number): boolean[] {
  return movedEveryBar(src, length(len), false)
}

/** Whether each bar ends `period` bars in a row that each went the same way (`up`, or down) from the bar before. */
function movedEveryBar(src: Series, period: number, up: boolean): boolean[] {
  const x = dense(src)
  const out = new Array<boolean>(x.length)
  let streak = 0
  for (let t = 0; t < x.length; t++) {
    // A comparison with a bar that has no value is false, which ends the streak.
    const moved = t > 0 && (up ? x[t] > x[t - 1] : x[t] < x[t - 1])
    streak = moved ? streak + 1 : 0
    out[t] = streak >= period
  }
  return out
}

/** A moving average by type name, as returned by input.ma(): SMA, EMA, SMMA (RMA), WMA, VWMA. */
export function ma(type: string, src: Series, len: number, vol?: Series): Out {
  switch (type) {
    case 'EMA': return ema(src, len)
    case 'SMMA (RMA)':
    case 'RMA':
    case 'SMMA': return rma(src, len)
    case 'WMA': return wma(src, len)
    case 'VWMA':
      if (!vol) throw new Error('ta.ma: VWMA needs the volume series as its 4th argument.')
      return vwma(src, vol, len)
    case 'HMA': return hma(src, len)
    default: return sma(src, len)
  }
}

// The functions the classic engine had and this one lacked, same names and maths.
export { bb, bbw, cross, macd, valuewhen, variance } from './classic'
