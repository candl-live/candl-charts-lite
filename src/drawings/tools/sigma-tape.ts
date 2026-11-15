import type { Candle } from '../../core/types'
import type { MeasureRangeDrawing, RangeStat } from '../types'
import { createRangeTool } from './range-shared'
import { sigmaTapeStats, type SigmaTapeStats } from './smart-math'
import { candlesKey, DrawingCache, pointKey } from './smart-shared'

const statsCache = new DrawingCache<SigmaTapeStats>()

/** The tape's stats, cached: ranking the move walks the whole history. */
export function cachedSigmaTapeStats(drawing: MeasureRangeDrawing, candles: readonly Candle[]): SigmaTapeStats {
  const key = `${pointKey(drawing.a)}|${pointKey(drawing.b)}|${candlesKey(candles)}`
  return statsCache.get(drawing, key, () => sigmaTapeStats(candles, drawing.a, drawing.b))
}

const SIGMA_STATS: ReadonlySet<RangeStat> = new Set(['sigma', 'atr', 'percentile'])

/** "+1.25σ · 2.3× ATR · 87th %ile": how big the move is for this chart (the
 *  parts in `chosen` the history can tell). */
export function sigmaLine(stats: SigmaTapeStats, chosen: ReadonlySet<RangeStat> = SIGMA_STATS): string | null {
  const parts: string[] = []
  if (chosen.has('sigma') && stats.sigmas !== null) parts.push(`${stats.sigmas < 0 ? '−' : '+'}${Math.abs(stats.sigmas).toFixed(2)}σ`)
  if (chosen.has('atr') && stats.atrs !== null) parts.push(`${stats.atrs.toFixed(1)}× ATR`)
  if (chosen.has('percentile') && stats.percentile !== null) parts.push(`${ordinal(stats.percentile)} %ile`)
  return parts.length > 0 ? parts.join(' · ') : null
}

/** "1st", "2nd", "3rd", "11th", "87th". */
export function ordinal(value: number): string {
  const lastTwo = Math.abs(value) % 100
  if (lastTwo >= 11 && lastTwo <= 13) return `${value}th`
  const last = Math.abs(value) % 10
  return `${value}${last === 1 ? 'st' : last === 2 ? 'nd' : last === 3 ? 'rd' : 'th'}`
}

/**
 * A measure that knows the chart: the move from a to b, then how big that is
 * here — in standard deviations of every move over as many bars, in ATRs, and
 * as a percentile of those moves. Its settings are the usual Date and
 * price range's, its own three readings joining the Stats checklist.
 */
export const sigmaTapeTool = createRangeTool(
  'sigma-tape',
  'Sigma Tape',
  '<path d="M6.91 17.09L17.09 6.91M7.6 14.1L9.9 16.4M10.85 10.85L13.15 13.15M14.1 7.6L16.4 9.9"/><circle cx="5.5" cy="18.5" r="2"/><circle cx="18.5" cy="5.5" r="2"/>',
  {
    arrows: 'diagonal',
    directional: true,
    stats: ['price-range', 'percent-change', 'pips', 'bars', 'date-range', 'volume', 'sigma', 'atr', 'percentile'],
    defaultStats: ['price-range', 'percent-change', 'bars', 'date-range', 'sigma', 'atr', 'percentile'],
    border: true,
    extraLines(drawing, context, chosen) {
      if (![...SIGMA_STATS].some((stat) => chosen.has(stat))) return []
      const sigma = sigmaLine(cachedSigmaTapeStats(drawing, context.candles), chosen)
      return sigma ? [sigma] : []
    },
  },
)
