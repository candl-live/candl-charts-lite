import { describe, expect, it } from 'vitest'
import { alma, correlation, dev, falling, highestbars, linreg, lowestbars, median, percentile_nearest_rank, percentrank, rising, sma, stdev, sum, wma, type Out, type Series } from './ta'
import { SortedWindow, dense } from './windows'

// The window functions keep running totals, a deque or a sorted window as they slide. Each is checked here against
// the plain way of working it out: every bar's window read from scratch.

const valueAt = (src: Series, i: number): number | null => {
  const v = src[i]
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

/** `read` of each whole trailing window of `period` values (null where the window has a gap), from scratch. */
function plain(src: Series, period: number, read: (window: number[], t: number) => number | null, before = 0): Out {
  const out: Out = new Array(src.length).fill(null)
  for (let t = period - 1 + before; t < src.length; t++) {
    const window: number[] = []
    for (let j = t - before - period + 1; j <= t - before; j++) {
      const v = valueAt(src, j)
      if (v === null) break
      window.push(v)
    }
    if (window.length === period && (before === 0 || valueAt(src, t) !== null)) out[t] = read(window, t)
  }
  return out
}

const total = (values: number[]): number => values.reduce((a, b) => a + b, 0)
const mean = (values: number[]): number => total(values) / values.length

const plainWma = (src: Series, p: number): Out => plain(src, p, (w) => total(w.map((v, j) => v * (j + 1))) / ((p * (p + 1)) / 2))
const plainStdev = (src: Series, p: number): Out => plain(src, p, (w) => Math.sqrt(total(w.map((v) => (v - mean(w)) ** 2)) / p))
const plainDev = (src: Series, p: number): Out => plain(src, p, (w) => total(w.map((v) => Math.abs(v - mean(w)))) / p)
const plainMedian = (src: Series, p: number): Out => plain(src, p, (w) => {
  const sorted = [...w].sort((a, b) => a - b)
  return p % 2 === 1 ? sorted[p >> 1] : (sorted[(p >> 1) - 1] + sorted[p >> 1]) / 2
})
const plainRank = (src: Series, p: number, pct: number): Out => plain(src, p, (w) => [...w].sort((a, b) => a - b)[Math.max(1, Math.ceil((pct / 100) * p)) - 1])
const plainLinreg = (src: Series, p: number, offset: number): Out => plain(src, p, (w) => {
  const sumX = (p * (p - 1)) / 2
  const sumXX = ((p - 1) * p * (2 * p - 1)) / 6
  const denom = p * sumXX - sumX * sumX
  const sumY = total(w)
  const sumXY = total(w.map((y, x) => x * y))
  const slope = denom === 0 ? 0 : (p * sumXY - sumX * sumY) / denom
  return (sumY - slope * sumX) / p + slope * (p - 1 - offset)
})
const plainExtremeBars = (src: Series, p: number, max: boolean): Out => plain(src, p, (w) => {
  let best = 0
  for (let ago = 1; ago < p; ago++) {
    const v = w[p - 1 - ago]
    const held = w[p - 1 - best]
    if (max ? v > held : v < held) best = ago
  }
  return -best
})
const plainPercentrank = (src: Series, p: number): Out => plain(src, p, (w, t) => (100 * w.filter((v) => v <= (valueAt(src, t) as number)).length) / p, 1)
const plainAlma = (src: Series, p: number): Out => {
  const m = 0.85 * (p - 1)
  const s = p / 6
  const weights = Array.from({ length: p }, (_, i) => Math.exp(-((i - m) ** 2) / (2 * s * s)))
  return plain(src, p, (w) => total(w.map((v, i) => v * weights[i])) / total(weights))
}
function plainCorrelation(a: Series, b: Series, p: number): Out {
  const out: Out = new Array(a.length).fill(null)
  for (let t = p - 1; t < a.length; t++) {
    const xs: number[] = []
    const ys: number[] = []
    for (let j = t - p + 1; j <= t; j++) {
      const x = valueAt(a, j)
      const y = valueAt(b, j)
      if (x === null || y === null) break
      xs.push(x)
      ys.push(y)
    }
    if (xs.length !== p) continue
    const mx = mean(xs)
    const my = mean(ys)
    const va = total(xs.map((x) => (x - mx) ** 2))
    const vb = total(ys.map((y) => (y - my) ** 2))
    // A series that didn't move over the window: 0.
    const flat = xs.every((x) => x === xs[0]) || ys.every((y) => y === ys[0])
    out[t] = flat ? 0 : va <= 0 || vb <= 0 ? null : total(xs.map((x, i) => (x - mx) * (ys[i] - my))) / Math.sqrt(va * vb)
  }
  return out
}
function plainMoved(src: Series, p: number, up: boolean): boolean[] {
  return Array.from({ length: src.length }, (_, t) => {
    if (t < p) return false
    for (let j = t - p + 1; j <= t; j++) {
      const a = valueAt(src, j)
      const b = valueAt(src, j - 1)
      if (a === null || b === null || !(up ? a > b : a < b)) return false
    }
    return true
  })
}

/** A repeatable stream of numbers in [0, 1). */
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

/** A walk around `base` with what trips a running total up: gaps, flat stretches, sudden jumps and repeated values. */
function walk(n: number, seed: number, base: number): (number | null)[] {
  const random = seeded(seed)
  const out: (number | null)[] = []
  let price = base
  let flat = 0
  for (let i = 0; i < n; i++) {
    const roll = random()
    if (flat > 0) flat -= 1
    else if (roll < 0.002) flat = 40 + Math.floor(random() * 700)
    else if (roll < 0.004) price *= random() < 0.5 ? 0.5 : 2.5
    else price += Math.round((random() - 0.5) * base * 0.02 * 100) / 100
    out.push(roll > 0.997 ? null : price)
  }
  return out
}

const PERIODS = [1, 2, 3, 14, 32, 33, 50, 200, 500]
const SERIES = [walk(4_000, 7, 100), walk(4_000, 11, 60_000), walk(4_000, 23, 0.0004)]

/** The same gaps, and the same numbers to nine digits of the series' own size. */
function expectClose(got: Out, want: Out, scale: number, label: string): void {
  expect(got.length, label).toBe(want.length)
  const off: string[] = []
  for (let i = 0; i < want.length; i++) {
    const a = got[i]
    const b = want[i]
    const bad = a === null || b === null ? a !== b : Math.abs(a - b) > 1e-9 * Math.max(scale, Math.abs(b))
    if (bad && off.length < 5) off.push(`[${i}] got ${a} want ${b}`)
  }
  expect(off, label).toEqual([])
}

describe('the window functions match the plain way of working them out', () => {
  for (const [k, series] of SERIES.entries()) {
    const scale = Math.max(...series.map((v) => Math.abs(v ?? 0)))
    for (const p of PERIODS) {
      const label = (name: string): string => `${name}(${p}) on series ${k}`
      it(`series ${k}, length ${p}`, () => {
        expectClose(sma(series, p), plain(series, p, mean), scale, label('sma'))
        expectClose(sum(series, p), plain(series, p, total), scale * p, label('sum'))
        expectClose(wma(series, p), plainWma(series, p), scale, label('wma'))
        expectClose(stdev(series, p), plainStdev(series, p), scale, label('stdev'))
        expectClose(dev(series, p), plainDev(series, p), scale, label('dev'))
        expectClose(alma(series, p), plainAlma(series, p), scale, label('alma'))
        expectClose(linreg(series, p), plainLinreg(series, p, 0), scale, label('linreg'))
        expectClose(linreg(series, p, 3), plainLinreg(series, p, 3), scale, label('linreg offset 3'))
        expect(median(series, p), label('median')).toEqual(plainMedian(series, p))
        expect(percentile_nearest_rank(series, p, 50), label('percentile 50')).toEqual(plainRank(series, p, 50))
        expect(percentile_nearest_rank(series, p, 90), label('percentile 90')).toEqual(plainRank(series, p, 90))
        expect(highestbars(series, p), label('highestbars')).toEqual(plainExtremeBars(series, p, true))
        expect(lowestbars(series, p), label('lowestbars')).toEqual(plainExtremeBars(series, p, false))
        expect(percentrank(series, p), label('percentrank')).toEqual(plainPercentrank(series, p))
        expect(rising(series, p), label('rising')).toEqual(plainMoved(series, p, true))
        expect(falling(series, p), label('falling')).toEqual(plainMoved(series, p, false))
      })
    }
  }

  it('correlation between two walks, flat stretches and gaps included', () => {
    const a = walk(4_000, 31, 100)
    const b = walk(4_000, 37, 2_500)
    for (const p of PERIODS.filter((period) => period > 1)) {
      const got = correlation(a, b, p)
      const want = plainCorrelation(a, b, p)
      const off: string[] = []
      for (let i = 0; i < want.length; i++) {
        const x = got[i]
        const y = want[i]
        const bad = x === null || y === null ? x !== y : Math.abs(x - y) > 1e-7
        if (bad && off.length < 5) off.push(`[${i}] got ${x} want ${y}`)
      }
      expect(off, `correlation(${p})`).toEqual([])
    }
  })

  it('a window of one value repeated has no deviation at all, short or long', () => {
    const series = [...walk(600, 5, 100), ...new Array<number>(700).fill(123.456)]
    for (const p of [20, 200, 500]) {
      expect(stdev(series, p).at(-1), `stdev(${p})`).toBe(0)
      expect(correlation(series, series.map((_, i) => 50 + Math.sin(i)), p).at(-1), `correlation(${p})`).toBe(0)
    }
  })

  it('a short window is worked out fresh: equal values average to themselves exactly', () => {
    const series = [...walk(3_000, 3, 60_000), 0.1, 0.1, 0.1]
    expect(sma(series, 2).at(-1)).toBe(0.1)
    expect(wma(series, 2).at(-1)).toBeCloseTo(0.1, 15)
    expect(stdev(series, 2).at(-1)).toBe(0)
  })
})

describe('a sorted window', () => {
  it('keeps its values in order as they come and go, equal ones included', () => {
    const window = new SortedWindow(4)
    for (const value of [5, 1, 5, 3]) window.insert(value)
    expect([0, 1, 2, 3].map((rank) => window.at(rank))).toEqual([1, 3, 5, 5])
    expect(window.countAtMost(4)).toBe(2)
    expect(window.countAtMost(5)).toBe(4)
    window.remove(5)
    window.insert(2)
    expect([0, 1, 2, 3].map((rank) => window.at(rank))).toEqual([1, 2, 3, 5])
    window.clear()
    expect(window.size).toBe(0)
  })

  it('reads a series as numbers, a bar without a value as NaN', () => {
    expect([...dense([1, null, undefined, Number.POSITIVE_INFINITY, 2])]).toEqual([1, NaN, NaN, NaN, 2])
    expect([...dense(Float64Array.of(1, NaN, 3))]).toEqual([1, NaN, 3])
  })
})
