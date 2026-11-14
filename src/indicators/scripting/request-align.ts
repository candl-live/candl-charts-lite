/**
 * Lining up another market's or time frame's bars with the chart's (request()):
 * each chart bar gets the latest value of the other series that is known by the time the
 * chart bar CLOSES, so nothing a script reads is from a bar that had not closed. A higher
 * time frame's value therefore holds until its own bar closes; the same time frame's is the
 * bar itself. Ported from the classic engine's alignment.
 */
import type { Candle } from '../../core/types'
import type { RequestField } from './engine'

export function fieldValue(bar: Candle, field: RequestField): number {
  switch (field) {
    case 'open': return bar.open
    case 'high': return bar.high
    case 'low': return bar.low
    case 'volume': return bar.volume
    case 'hl2': return (bar.high + bar.low) / 2
    case 'hlc3': return (bar.high + bar.low + bar.close) / 3
    case 'ohlc4': return (bar.open + bar.high + bar.low + bar.close) / 4
    default: return bar.close
  }
}

/**
 * `depBars` (oldest first) on the chart's `barTimes` (bar opens, oldest first, `chartMs` long). A bar
 * of the other series counts from the moment it closed: when the next one opens (so a month
 * or a session ends where it really does), or its length after its own open for the last one.
 * One pass, O(bars + other bars). NaN where nothing has closed yet.
 */
export function alignByClose(barTimes: ArrayLike<number>, chartMs: number, depBars: readonly Candle[], depMs: number, field: RequestField): Float64Array {
  const n = barTimes.length
  const out = new Float64Array(n).fill(Number.NaN)
  if (depBars.length === 0 || n === 0) return out
  const closeOf = (k: number): number => (k + 1 < depBars.length ? depBars[k + 1]!.time : depBars[k]!.time + depMs)
  let k = 0
  let latest = Number.NaN
  for (let i = 0; i < n; i++) {
    const barClose = i + 1 < n ? barTimes[i + 1]! : barTimes[i]! + chartMs
    while (k < depBars.length && closeOf(k) <= barClose) {
      latest = fieldValue(depBars[k]!, field)
      k++
    }
    out[i] = latest
  }
  return out
}
