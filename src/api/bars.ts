import type { Candle } from '../core/types'
import type { BarData } from './types'

/** A bar the chart holds, as the public API hands it out. */
export function toBarData(candle: Candle): BarData {
  return { timestamp: candle.time, open: candle.open, high: candle.high, low: candle.low, close: candle.close, volume: candle.volume }
}
