import { describe, expect, it } from 'vitest'
import { crossover, sma, sum } from './ta'

/** BTC-like 1m closes to one decimal, a few thousand bars, with the same close twice now and then. */
function closes(): number[] {
  let seed = 7
  const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647
  const out: number[] = []
  let price = 80_000
  for (let i = 0; i < 5000; i++) {
    price = Math.round((price + (random() - 0.5) * 40) * 10) / 10
    out.push(price)
    if (random() < 0.1) out.push(price)
  }
  // Down into 80,678.9, then 80,678.9 again (the deck's alert at 01:49:02).
  out.push(80_700.3, 80_678.9, 80_678.9)
  return out
}

describe('ta.sma over a long history', () => {
  it('averages two equal closes to exactly that close, so crossover stays quiet', () => {
    const close = closes()
    const average = sma(close, 2)
    expect(average.at(-1)).toBe(80_678.9)
    for (let i = 1; i < close.length; i++) if (close[i] === close[i - 1]) expect(average[i]).toBe(close[i])
    const crosses = crossover(close, average)
    expect(crosses.at(-1)).toBe(false)
    for (let i = 1; i < close.length; i++) if (close[i] === close[i - 1]) expect(crosses[i]).toBe(false)
  })

  it('adds a short window up fresh, and a long one as before', () => {
    const close = closes()
    expect(sum(close, 3).at(-1)).toBe(80_700.3 + 80_678.9 + 80_678.9)
    const long = sma(close, 50)
    let running = 0
    for (let i = 0; i < close.length; i++) {
      running += close[i]!
      if (i >= 50) running -= close[i - 50]!
    }
    expect(long.at(-1)).toBe(running / 50)
  })
})
