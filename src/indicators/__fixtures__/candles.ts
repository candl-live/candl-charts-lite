import type { Candle } from '../../core/types'

/** Deterministic random-walk candles (LCG), shared by the golden fixtures and tests. */
export function makeCandles(n: number, seed = 7): Candle[] {
  let s = seed
  const rand = (): number => {
    s = (s * 1103515245 + 12345) % 2147483648
    return s / 2147483648
  }
  const candles: Candle[] = []
  let price = 100
  for (let i = 0; i < n; i++) {
    const open = price
    const close = Math.max(1, open + (rand() - 0.5) * 4)
    const high = Math.max(open, close) + rand() * 2
    const low = Math.min(open, close) - rand() * 2
    candles.push({ time: 1_700_000_000_000 + i * 60_000, open, high, low, close, volume: 10 + rand() * 1000 })
    price = close
  }
  // A flat stretch so the flat-window branches (Stoch 50, %R −50, CCI 0, zero ATR) are covered.
  for (let i = Math.floor(n * 0.6); i < Math.floor(n * 0.6) + 25 && i < n; i++) {
    const p = candles[i - 1]?.close ?? 100
    candles[i] = { ...candles[i], open: p, high: p, low: p, close: p }
  }
  return candles
}
