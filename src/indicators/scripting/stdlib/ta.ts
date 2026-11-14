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
 * Windows up to this long are added up fresh on every bar instead of from the
 * running total, whose residue (~1e-10 after a long history) made sma(close, 2)
 * of two equal closes differ from them, so a crossover fired on equal values
 *. Longer windows keep the O(n) running total.
 */
const FRESH_SUM_MAX = 32

/** The `period` values up to `end`, added up fresh, oldest first (the caller knows none is missing). */
function windowSum(src: Series, end: number, period: number): number {
  let total = 0
  for (let i = end - period + 1; i <= end; i++) total += at(src, i)!
  return total
}

/** Simple moving average. Null unless the whole trailing window is valid. */
export function sma(src: Series, len: number): Out {
  const period = length(len)
  const out = empty(src.length)
  let sum = 0
  let missing = 0
  for (let i = 0; i < src.length; i++) {
    const v = at(src, i)
    if (v === null) missing++
    else sum += v
    if (i >= period) {
      const old = at(src, i - period)
      if (old === null) missing--
      else sum -= old
    }
    if (i >= period - 1 && missing === 0) out[i] = (period <= FRESH_SUM_MAX ? windowSum(src, i, period) : sum) / period
  }
  return out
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
  const out = empty(src.length)
  const weightSum = (period * (period + 1)) / 2
  for (let i = period - 1; i < src.length; i++) {
    let acc = 0
    let ok = true
    for (let j = 0; j < period; j++) {
      const v = at(src, i - period + 1 + j)
      if (v === null) {
        ok = false
        break
      }
      acc += v * (j + 1)
    }
    if (ok) out[i] = acc / weightSum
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
  const mean = sma(src, period)
  const out = empty(src.length)
  for (let i = period - 1; i < src.length; i++) {
    const m = mean[i]
    if (m === null) continue
    let sumSq = 0
    for (let j = i - period + 1; j <= i; j++) {
      const d = (at(src, j) as number) - m
      sumSq += d * d
    }
    out[i] = Math.sqrt(sumSq / period)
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
  const period = length(len)
  const out = empty(src.length)
  let acc = 0
  let missing = 0
  for (let i = 0; i < src.length; i++) {
    const v = at(src, i)
    if (v === null) missing++
    else acc += v
    if (i >= period) {
      const old = at(src, i - period)
      if (old === null) missing--
      else acc -= old
    }
    if (i >= period - 1 && missing === 0) out[i] = period <= FRESH_SUM_MAX ? windowSum(src, i, period) : acc
  }
  return out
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
  const mean = sma(src, period)
  const out = empty(src.length)
  for (let i = period - 1; i < src.length; i++) {
    const m = mean[i]
    if (m === null) continue
    let acc = 0
    for (let j = i - period + 1; j <= i; j++) acc += Math.abs((at(src, j) as number) - m)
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
  const out = empty(src.length)
  for (let t = period - 1; t < src.length; t++) {
    let acc = 0
    let ok = true
    for (let i = 0; i < period; i++) {
      const v = at(src, t - (period - 1 - i))
      if (v === null) {
        ok = false
        break
      }
      acc += v * weights[i]
    }
    if (ok) out[t] = acc / norm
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
  const out = empty(src.length)
  const sumX = (period * (period - 1)) / 2
  const sumXX = ((period - 1) * period * (2 * period - 1)) / 6
  const denom = period * sumXX - sumX * sumX
  for (let t = period - 1; t < src.length; t++) {
    let sumY = 0
    let sumXY = 0
    let ok = true
    for (let x = 0; x < period; x++) {
      const y = at(src, t - period + 1 + x)
      if (y === null) {
        ok = false
        break
      }
      sumY += y
      sumXY += x * y
    }
    if (!ok) continue
    const slope = denom === 0 ? 0 : (period * sumXY - sumX * sumY) / denom
    const intercept = (sumY - slope * sumX) / period
    out[t] = intercept + slope * (period - 1 - offset)
  }
  return out
}

/** Median of the trailing window. */
export function median(src: Series, len: number): Out {
  const period = length(len)
  const out = empty(src.length)
  const window: number[] = []
  for (let t = period - 1; t < src.length; t++) {
    window.length = 0
    let ok = true
    for (let j = t - period + 1; j <= t; j++) {
      const v = at(src, j)
      if (v === null) {
        ok = false
        break
      }
      window.push(v)
    }
    if (!ok) continue
    window.sort((a, b) => a - b)
    const mid = period >> 1
    out[t] = period % 2 === 1 ? window[mid] : (window[mid - 1] + window[mid]) / 2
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

function extremeBars(src: Series, len: number, max: boolean): Out {
  const period = length(len)
  const out = empty(src.length)
  for (let t = period - 1; t < src.length; t++) {
    let best = max ? -Infinity : Infinity
    let bestAgo = 0
    let ok = true
    // Newest first, strict comparison: on a tie the most recent bar wins.
    for (let ago = 0; ago < period; ago++) {
      const v = at(src, t - ago)
      if (v === null) {
        ok = false
        break
      }
      if (max ? v > best : v < best) {
        best = v
        bestAgo = ago
      }
    }
    if (ok) out[t] = -bestAgo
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
  const out = empty(src.length)
  for (let t = period; t < src.length; t++) {
    const v = at(src, t)
    if (v === null) continue
    let count = 0
    let ok = true
    for (let j = t - period; j < t; j++) {
      const p = at(src, j)
      if (p === null) {
        ok = false
        break
      }
      if (p <= v) count++
    }
    if (ok) out[t] = (100 * count) / period
  }
  return out
}

/** Pearson correlation of a and b over the trailing window. */
export function correlation(a: Series, b: Series, len: number): Out {
  const period = length(len)
  const out = empty(a.length)
  for (let t = period - 1; t < a.length; t++) {
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0
    let ok = true
    for (let j = t - period + 1; j <= t; j++) {
      const x = at(a, j)
      const y = at(b, j)
      if (x === null || y === null) {
        ok = false
        break
      }
      sa += x; sb += y; saa += x * x; sbb += y * y; sab += x * y
    }
    if (!ok) continue
    const cov = sab / period - (sa / period) * (sb / period)
    const va = saa / period - (sa / period) ** 2
    const vb = sbb / period - (sb / period) ** 2
    out[t] = va <= 0 || vb <= 0 ? null : cov / Math.sqrt(va * vb)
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
  const period = length(len)
  return Array.from({ length: src.length }, (_, t) => {
    if (t < period) return false
    for (let j = t - period + 1; j <= t; j++) {
      const a = at(src, j), b = at(src, j - 1)
      if (a === null || b === null || !(a > b)) return false
    }
    return true
  })
}

/** Falling: src has gone down on every one of the last `len` bars. */
export function falling(src: Series, len: number): boolean[] {
  const period = length(len)
  return Array.from({ length: src.length }, (_, t) => {
    if (t < period) return false
    for (let j = t - period + 1; j <= t; j++) {
      const a = at(src, j), b = at(src, j - 1)
      if (a === null || b === null || !(a < b)) return false
    }
    return true
  })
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
