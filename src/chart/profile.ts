// Price profiles built from bars. Shared by Volume Footprint, TPO and Session Volume Profile.
import type { Candle } from '../core/types'
import { clockFor } from './timezones'

export interface Profile {
  rows: Float64Array
  rowH: number
  pLo: number
  max: number
  pocIndex: number
  total: number
  vaLow: number
  vaHigh: number
  hasSides: boolean
  buyRows: Float64Array
  sellRows: Float64Array
  buyTotal: number
  sellTotal: number
}

function clampRow(row: number, rowCount: number): number {
  return row < 0 ? 0 : row >= rowCount ? rowCount - 1 : row
}

export function buildProfile(
  candles: Candle[],
  from: number,
  to: number,
  pLo: number,
  pHi: number,
  rowCount: number,
  mode: 'volume' | 'tpo',
): Profile {
  const rows = new Float64Array(rowCount)
  const buyRows = new Float64Array(rowCount)
  const sellRows = new Float64Array(rowCount)
  let total = 0
  let sidedVolume = 0
  const rowH = pHi > pLo ? (pHi - pLo) / rowCount : 0
  if (rowH > 0) {
    for (let index = from; index <= to; index += 1) {
      const candle = candles[index]
      const weight = mode === 'volume' ? candle.volume : 1
      if (!(weight > 0)) continue
      const buyFraction = mode === 'volume' && typeof candle.buyVolume === 'number' && candle.volume > 0
        ? Math.min(1, Math.max(0, candle.buyVolume / candle.volume))
        : null
      const low = Math.max(candle.low, pLo)
      const high = Math.min(candle.high, pHi)
      if (high < low) continue
      const addRow = (row: number, value: number): void => {
        rows[row] += value
        total += value
        if (buyFraction !== null) {
          buyRows[row] += value * buyFraction
          sellRows[row] += value * (1 - buyFraction)
        }
      }
      const range = candle.high - candle.low
      if (range <= 0) {
        addRow(clampRow(Math.floor((candle.close - pLo) / rowH), rowCount), weight)
        if (buyFraction !== null) sidedVolume += weight
        continue
      }
      const firstRow = clampRow(Math.floor((low - pLo) / rowH), rowCount)
      const lastRow = clampRow(Math.ceil((high - pLo) / rowH) - 1, rowCount)
      if (mode === 'tpo') {
        for (let row = firstRow; row <= lastRow; row += 1) {
          rows[row] += 1
          total += 1
        }
      } else {
        for (let row = firstRow; row <= lastRow; row += 1) {
          const rowLow = pLo + row * rowH
          const overlap = Math.min(high, rowLow + rowH) - Math.max(low, rowLow)
          if (overlap > 0) addRow(row, weight * (overlap / range))
        }
        if (buyFraction !== null) sidedVolume += weight
      }
    }
  }

  let buyTotal = 0
  let sellTotal = 0
  let max = 0
  let pocIndex = -1
  for (let row = 0; row < rowCount; row += 1) {
    buyTotal += buyRows[row]
    sellTotal += sellRows[row]
    if (rows[row] > max) {
      max = rows[row]
      pocIndex = row
    }
  }
  const hasSides = mode === 'volume' && total > 0 && sidedVolume >= total - 1e-6
  let vaLow = pocIndex
  let vaHigh = pocIndex
  if (pocIndex >= 0 && total > 0) {
    let accumulated = rows[pocIndex]
    const target = total * 0.7
    while (accumulated < target && (vaLow > 0 || vaHigh < rowCount - 1)) {
      const below = vaLow > 0 ? rows[vaLow - 1] : -1
      const above = vaHigh < rowCount - 1 ? rows[vaHigh + 1] : -1
      if (above >= below && vaHigh < rowCount - 1) {
        vaHigh += 1
        accumulated += rows[vaHigh]
      } else if (vaLow > 0) {
        vaLow -= 1
        accumulated += rows[vaLow]
      } else break
    }
  }
  return {
    rows,
    rowH,
    pLo,
    max,
    pocIndex,
    total,
    vaLow,
    vaHigh,
    hasSides,
    buyRows,
    sellRows,
    buyTotal,
    sellTotal,
  }
}

export function priceExtent(candles: Candle[], from: number, to: number): { lo: number; hi: number } {
  let lo = Infinity
  let hi = -Infinity
  for (let index = from; index <= to; index += 1) {
    if (candles[index].low < lo) lo = candles[index].low
    if (candles[index].high > hi) hi = candles[index].high
  }
  return { lo, hi }
}

export interface SessionRange {
  from: number
  to: number
}

const DAY_MS = 86_400_000
/** Sessions are the days and months of the New York clock. */
const SESSION_ZONE = 'America/New_York'

/**
 * A number that is the same for every time in one session and different in
 * the next: the day on the New York clock, or the month for daily bars and
 * longer. From the zone's cached offset, since this runs for every bar on
 * screen in every frame.
 */
function sessionKey(timeMs: number, intervalMs: number): number {
  const wall = timeMs + clockFor(SESSION_ZONE).offsetMs(timeMs)
  if (intervalMs < DAY_MS) return Math.floor(wall / DAY_MS)
  const date = new Date(wall)
  return date.getUTCFullYear() * 12 + date.getUTCMonth()
}

export function groupSessions(
  candles: Candle[],
  from: number,
  to: number,
  intervalMs: number,
): SessionRange[] {
  const sessions: SessionRange[] = []
  if (to < from || from < 0) return sessions
  let start = from
  const firstKey = sessionKey(candles[from].time, intervalMs)
  while (start > 0 && sessionKey(candles[start - 1].time, intervalMs) === firstKey) start -= 1
  let key = firstKey
  for (let index = from + 1; index <= to; index += 1) {
    const nextKey = sessionKey(candles[index].time, intervalMs)
    if (nextKey !== key) {
      sessions.push({ from: start, to: index - 1 })
      start = index
      key = nextKey
    }
  }
  sessions.push({ from: start, to })
  return sessions
}
