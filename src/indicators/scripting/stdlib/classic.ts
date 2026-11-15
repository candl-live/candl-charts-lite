/**
 * The functions the classic engine had and this one lacked, with
 * the same names and the same maths, so a script written for it runs the same
 * here: `ta.macd`, `bb`, `bbw`, `cross`, `variance` and `valuewhen`, and the ones
 * that work on the chart's own bars (`ta.vwap`, `mfi`, `dmi`, `adx`, `supertrend`,
 * `obv`, `psar`, `pivothigh`, `pivotlow`, and the no-argument forms of `tr`,
 * `atr` and `vwma`), which the engine binds to each run's bars (see boundTa).
 *
 * The classic engine's moving averages differ from `ta.ema` and `ta.rma` in one
 * thing: they start again after a gap in their input, where those carry on
 * (way). They are kept here, private, so the ported functions give the
 * classic engine's numbers to the last digit; the golden test (classic-golden.test.ts)
 * holds them to it.
 */
import type { Out, Series } from './ta'

/** A length argument as a whole number of at least one. */
function len(n: number): number {
  return Math.max(1, Math.floor(Number.isFinite(n) ? n : 1))
}

const empty = (n: number): Out => new Array<number | null>(n).fill(null)
const has = (value: number | null | undefined): value is number => value !== null && value !== undefined

/** Simple moving average; a value only where the whole window has values. */
function classicSma(src: Series, period: number): Out {
  const out = empty(src.length)
  if (period <= 0) return out
  let sum = 0
  let missing = 0
  for (let i = 0; i < src.length; i++) {
    const v = src[i]
    if (!has(v)) missing++
    else sum += v
    if (i >= period) {
      const old = src[i - period]
      if (!has(old)) missing--
      else sum -= old
    }
    if (i >= period - 1 && missing === 0) out[i] = sum / period
  }
  return out
}

/** Exponential moving average seeded with the simple average of its first `period` values; a gap starts it again. */
function classicEma(src: Series, period: number): Out {
  const out = empty(src.length)
  if (period <= 0) return out
  const alpha = 2 / (period + 1)
  let prev: number | null = null
  let seedSum = 0
  let seedCount = 0
  for (let i = 0; i < src.length; i++) {
    const v = src[i]
    if (!has(v)) {
      prev = null
      seedSum = 0
      seedCount = 0
      continue
    }
    if (prev !== null) {
      prev = (v - prev) * alpha + prev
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

/** Wilder's smoothing (RMA): seeded the same way, then (prev × (period − 1) + v) / period; a gap starts it again. */
function classicWilder(src: Series, period: number): Out {
  const out = empty(src.length)
  if (period <= 0) return out
  let prev: number | null = null
  let seedSum = 0
  let seedCount = 0
  for (let i = 0; i < src.length; i++) {
    const v = src[i]
    if (!has(v)) {
      prev = null
      seedSum = 0
      seedCount = 0
      continue
    }
    if (prev !== null) {
      prev = (prev * (period - 1) + v) / period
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

/** Rolling population standard deviation. */
function classicStdev(src: Series, period: number): Out {
  const p = len(period)
  const out = empty(src.length)
  for (let i = p - 1; i < src.length; i++) {
    let sum = 0
    let ok = true
    for (let j = i - p + 1; j <= i; j++) {
      const v = src[j]
      if (!has(v)) {
        ok = false
        break
      }
      sum += v
    }
    if (!ok) continue
    const mean = sum / p
    let sq = 0
    for (let j = i - p + 1; j <= i; j++) sq += ((src[j] as number) - mean) ** 2
    out[i] = Math.sqrt(sq / p)
  }
  return out
}

/** Rolling sum over `period`; null if any value in the window is. */
function rollingSum(src: Series, period: number): Out {
  const p = len(period)
  const out = empty(src.length)
  for (let i = p - 1; i < src.length; i++) {
    let s = 0
    let ok = true
    for (let j = i - p + 1; j <= i; j++) {
      const v = src[j]
      if (!has(v)) {
        ok = false
        break
      }
      s += v
    }
    if (ok) out[i] = s
  }
  return out
}

function crossoverSeries(a: Series, b: Series): boolean[] {
  const out: boolean[] = new Array(Math.max(a.length, b.length)).fill(false)
  for (let i = 1; i < out.length; i++) {
    const a0 = a[i - 1]
    const b0 = b[i - 1]
    const a1 = a[i]
    const b1 = b[i]
    if (a0 == null || b0 == null || a1 == null || b1 == null) continue
    out[i] = a0 <= b0 && a1 > b1
  }
  return out
}

function crossunderSeries(a: Series, b: Series): boolean[] {
  const out: boolean[] = new Array(Math.max(a.length, b.length)).fill(false)
  for (let i = 1; i < out.length; i++) {
    const a0 = a[i - 1]
    const b0 = b[i - 1]
    const a1 = a[i]
    const b1 = b[i]
    if (a0 == null || b0 == null || a1 == null || b1 == null) continue
    out[i] = a0 >= b0 && a1 < b1
  }
  return out
}

// ----- the functions that need no chart -------------------------------------------------

/** True where `a` crosses `b` in either direction. */
export function cross(a: Series, b: Series): boolean[] {
  const over = crossoverSeries(a, b)
  const under = crossunderSeries(a, b)
  return over.map((value, index) => value || under[index]!)
}

/** MACD line (fast EMA − slow EMA), its signal line (an EMA of it) and their difference. */
export function macd(src: Series, fast: number, slow: number, signal: number): { macd: Out; signal: Out; hist: Out } {
  const quick = classicEma(src, len(fast))
  const slowly = classicEma(src, len(slow))
  const line = quick.map((v, i) => (v === null || slowly[i] === null ? null : v - (slowly[i] as number)))
  const smoothed = classicEma(line, len(signal))
  const hist = line.map((v, i) => (v === null || smoothed[i] === null ? null : v - (smoothed[i] as number)))
  return { macd: line, signal: smoothed, hist }
}

/** Rolling variance (population): the square of `stdev`. */
export function variance(src: Series, length: number): Out {
  return classicStdev(src, length).map((v) => (v === null ? null : v * v))
}

/** The value of `src` at the bar `cond` was true, `occurrence` times ago (0 = the latest). */
export function valuewhen(cond: ArrayLike<unknown>, src: Series, occurrence = 0): Out {
  const occ = Math.max(0, Math.floor(occurrence))
  const out = empty(src.length)
  const hits: number[] = []
  for (let i = 0; i < src.length; i++) {
    if (cond[i]) hits.push(i)
    if (hits.length > occ) {
      const v = src[hits[hits.length - 1 - occ]!]
      out[i] = has(v) ? v : null
    }
  }
  return out
}

/** Bollinger Bands: the basis is the simple average, the bands ± `mult` population standard deviations around it. */
export function bb(src: Series, period: number, mult = 2): { basis: Out; upper: Out; lower: Out } {
  const p = len(period)
  const m = Number.isFinite(mult) ? mult : 2
  const basis = classicSma(src, p)
  const upper = empty(src.length)
  const lower = empty(src.length)
  for (let i = p - 1; i < src.length; i++) {
    const mean = basis[i]
    if (mean === null || mean === undefined) continue
    let sumSq = 0
    let ok = true
    for (let j = i - p + 1; j <= i; j++) {
      const v = src[j]
      if (!has(v)) {
        ok = false
        break
      }
      const d = v - mean
      sumSq += d * d
    }
    if (!ok) continue
    const sd = Math.sqrt(sumSq / p)
    upper[i] = mean + m * sd
    lower[i] = mean - m * sd
  }
  return { basis, upper, lower }
}

/** Bollinger Bandwidth: (upper − lower) / basis. */
export function bbw(src: Series, period: number, mult = 2): Out {
  const { basis, upper, lower } = bb(src, period, mult)
  return basis.map((b, i) => (b === null || b === 0 || upper[i] === null || lower[i] === null ? null : ((upper[i] as number) - (lower[i] as number)) / b))
}

// ----- the functions on the chart's own bars --------------------------------------------

/** The bars a run works on (the engine's columns). */
export interface BarColumns {
  open: ArrayLike<number>
  high: ArrayLike<number>
  low: ArrayLike<number>
  close: ArrayLike<number>
  volume: ArrayLike<number>
}

/** What `ta` gains for one run: the functions that read the run's own bars, and the fallbacks for the three the engine has another form of. */
export interface BoundTa {
  tr(...args: unknown[]): Out | number[]
  atr(...args: unknown[]): Out
  vwma(...args: unknown[]): Out
  vwap(): Out
  mfi(period: number): Out
  dmi(diLength: number, adxLength?: number): { plus: Out; minus: Out; adx: Out }
  adx(length: number): Out
  supertrend(period: number, mult: number): { supertrend: Out; direction: Out }
  obv(): Out
  psar(start?: number, increment?: number, maximum?: number): Out
  pivothigh(left: number, right: number): Out
  pivotlow(left: number, right: number): Out
}

/** The engine's own forms of the three that also take no chart: tried when the call isn't the chart's. */
export interface EngineTa {
  tr(...args: unknown[]): unknown
  atr(...args: unknown[]): unknown
  vwma(...args: unknown[]): unknown
}

/**
 * `ta` functions bound to one run's bars. `tr()`, `atr(length)` and `vwma(src, length)` work
 * on the chart's bars as the classic engine's did; given a series for each of their inputs
 * (`ta.atr(high, low, close, 14)`) they are the engine's own.
 */
export function boundTa(bars: BarColumns, own: EngineTa): BoundTa {
  const n = bars.close.length
  let trueRangeCache: number[] | null = null
  const trueRange = (): number[] => {
    if (trueRangeCache) return trueRangeCache
    const out = new Array<number>(n)
    for (let i = 0; i < n; i++) {
      out[i] = i === 0
        ? bars.high[i]! - bars.low[i]!
        : Math.max(bars.high[i]! - bars.low[i]!, Math.abs(bars.high[i]! - bars.close[i - 1]!), Math.abs(bars.low[i]! - bars.close[i - 1]!))
    }
    trueRangeCache = out
    return out
  }
  const volumeAt = (i: number): number => {
    const v = bars.volume[i]!
    return Number.isFinite(v) ? v : 0
  }
  const dmi = (diLength: number, adxLength = diLength): { plus: Out; minus: Out; adx: Out } => {
    const period = len(diLength)
    const adxPeriod = len(adxLength)
    const plusDM = empty(n)
    const minusDM = empty(n)
    for (let i = 1; i < n; i++) {
      const up = bars.high[i]! - bars.high[i - 1]!
      const down = bars.low[i - 1]! - bars.low[i]!
      plusDM[i] = up > down && up > 0 ? up : 0
      minusDM[i] = down > up && down > 0 ? down : 0
    }
    const range: Out = trueRange().slice()
    // Aligned with the movement series, which starts at the second bar.
    if (n > 0) range[0] = null
    const smoothedRange = classicWilder(range, period)
    const smoothedPlus = classicWilder(plusDM, period)
    const smoothedMinus = classicWilder(minusDM, period)
    const plus = empty(n)
    const minus = empty(n)
    const dx = empty(n)
    for (let i = 0; i < n; i++) {
      const t = smoothedRange[i]
      const pp = smoothedPlus[i]
      const mm = smoothedMinus[i]
      if (t === null || t === undefined || pp === null || pp === undefined || mm === null || mm === undefined || t === 0) continue
      const pdi = (100 * pp) / t
      const mdi = (100 * mm) / t
      plus[i] = pdi
      minus[i] = mdi
      const sum = pdi + mdi
      dx[i] = sum === 0 ? 0 : (100 * Math.abs(pdi - mdi)) / sum
    }
    return { plus, minus, adx: classicWilder(dx, adxPeriod) }
  }
  return {
    tr(...args) {
      return args.length === 0 ? trueRange().slice() : own.tr(...args) as Out
    },
    atr(...args) {
      return typeof args[0] === 'number' && args.length === 1 ? classicWilder(trueRange(), len(args[0])) : own.atr(...args) as Out
    },
    vwma(...args) {
      if (typeof args[1] !== 'number') return own.vwma(...args) as Out
      const src = args[0] as Series
      const p = len(args[1])
      const out = empty(n)
      for (let i = p - 1; i < n; i++) {
        let pv = 0
        let vv = 0
        let ok = true
        for (let j = i - p + 1; j <= i; j++) {
          const s = src[j]
          if (!has(s)) {
            ok = false
            break
          }
          pv += s * volumeAt(j)
          vv += volumeAt(j)
        }
        if (ok && vv !== 0) out[i] = pv / vv
      }
      return out
    },
    vwap() {
      let cumPV = 0
      let cumV = 0
      const out: Out = []
      for (let i = 0; i < n; i++) {
        const typical = (bars.high[i]! + bars.low[i]! + bars.close[i]!) / 3
        const v = volumeAt(i)
        cumPV += typical * v
        cumV += v
        out.push(cumV > 0 ? cumPV / cumV : null)
      }
      return out
    },
    mfi(period) {
      const typical = new Array<number>(n)
      for (let i = 0; i < n; i++) typical[i] = (bars.high[i]! + bars.low[i]! + bars.close[i]!) / 3
      const pos = empty(n)
      const neg = empty(n)
      for (let i = 1; i < n; i++) {
        const flow = typical[i]! * volumeAt(i)
        if (typical[i]! > typical[i - 1]!) {
          pos[i] = flow
          neg[i] = 0
        } else if (typical[i]! < typical[i - 1]!) {
          pos[i] = 0
          neg[i] = flow
        } else {
          pos[i] = 0
          neg[i] = 0
        }
      }
      const sp = rollingSum(pos, period)
      const sn = rollingSum(neg, period)
      const out = empty(n)
      for (let i = 0; i < n; i++) {
        const p = sp[i]
        const m = sn[i]
        if (p === null || p === undefined || m === null || m === undefined) continue
        out[i] = m === 0 ? 100 : 100 - 100 / (1 + p / m)
      }
      return out
    },
    dmi,
    adx: (length) => dmi(length).adx,
    supertrend(period, mult) {
      const m = Number.isFinite(mult) ? mult : 3
      const atr = classicWilder(trueRange(), len(period))
      const finalUpper = empty(n)
      const finalLower = empty(n)
      const line = empty(n)
      const direction = empty(n)
      let trendUp = true
      for (let i = 0; i < n; i++) {
        const a = atr[i]
        if (a === null || a === undefined) continue
        const mid = (bars.high[i]! + bars.low[i]!) / 2
        const upperBand = mid + m * a
        const lowerBand = mid - m * a
        const prevClose = i > 0 ? bars.close[i - 1]! : bars.close[i]!
        const prevUpper = i > 0 ? finalUpper[i - 1]! : null
        const prevLower = i > 0 ? finalLower[i - 1]! : null
        finalUpper[i] = prevUpper === null || upperBand < prevUpper || prevClose > prevUpper ? upperBand : prevUpper
        finalLower[i] = prevLower === null || lowerBand > prevLower || prevClose < prevLower ? lowerBand : prevLower
        const close = bars.close[i]!
        const prevLine = i > 0 ? line[i - 1]! : null
        if (prevLine === null) trendUp = close >= (finalUpper[i] as number)
        else if (prevLine === finalUpper[i - 1]) trendUp = close > (finalUpper[i] as number)
        else trendUp = close >= (finalLower[i] as number)
        line[i] = trendUp ? finalLower[i]! : finalUpper[i]!
        direction[i] = trendUp ? 1 : -1
      }
      return { supertrend: line, direction }
    },
    obv() {
      const out = empty(n)
      let total = 0
      for (let i = 0; i < n; i++) {
        if (i > 0) {
          const diff = bars.close[i]! - bars.close[i - 1]!
          if (diff > 0) total += bars.volume[i]!
          else if (diff < 0) total -= bars.volume[i]!
        }
        out[i] = total
      }
      return out
    },
    psar(start = 0.02, increment = 0.02, maximum = 0.2) {
      const out = empty(n)
      if (n < 2) return out
      let trendUp = bars.close[1]! >= bars.close[0]!
      let af = start
      let ep = trendUp ? bars.high[0]! : bars.low[0]!
      let sar = trendUp ? bars.low[0]! : bars.high[0]!
      out[0] = sar
      for (let i = 1; i < n; i++) {
        let next = sar + af * (ep - sar)
        if (trendUp) {
          next = Math.min(next, bars.low[i - 1]!, i >= 2 ? bars.low[i - 2]! : bars.low[i - 1]!)
          if (bars.low[i]! < next) {
            trendUp = false
            next = ep
            ep = bars.low[i]!
            af = start
          } else if (bars.high[i]! > ep) {
            ep = bars.high[i]!
            af = Math.min(maximum, af + increment)
          }
        } else {
          next = Math.max(next, bars.high[i - 1]!, i >= 2 ? bars.high[i - 2]! : bars.high[i - 1]!)
          if (bars.high[i]! > next) {
            trendUp = true
            next = ep
            ep = bars.high[i]!
            af = start
          } else if (bars.low[i]! < ep) {
            ep = bars.low[i]!
            af = Math.min(maximum, af + increment)
          }
        }
        sar = next
        out[i] = sar
      }
      return out
    },
    pivothigh(left, right) {
      const l = Math.max(0, Math.floor(left))
      const r = Math.max(0, Math.floor(right))
      const out = empty(n)
      for (let j = l; j < n - r; j++) {
        const top = bars.high[j]!
        let ok = true
        for (let k = j - l; k < j; k++) if (bars.high[k]! >= top) { ok = false; break }
        if (ok) for (let k = j + 1; k <= j + r; k++) if (bars.high[k]! >= top) { ok = false; break }
        if (ok) out[j + r] = top
      }
      return out
    },
    pivotlow(left, right) {
      const l = Math.max(0, Math.floor(left))
      const r = Math.max(0, Math.floor(right))
      const out = empty(n)
      for (let j = l; j < n - r; j++) {
        const bottom = bars.low[j]!
        let ok = true
        for (let k = j - l; k < j; k++) if (bars.low[k]! <= bottom) { ok = false; break }
        if (ok) for (let k = j + 1; k <= j + r; k++) if (bars.low[k]! <= bottom) { ok = false; break }
        if (ok) out[j + r] = bottom
      }
      return out
    },
  }
}
