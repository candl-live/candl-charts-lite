/**
 * A chart's price scale as it's kept with the chart: its mode
 * (Regular, Percent, Indexed to 100 or Log), Invert scale, Auto unticked (the
 * range it holds), Lock price to bar ratio and Scale price chart only. Only
 * what differs from the defaults is kept, in this shape.
 */
import { isPriceMode, type PriceMode } from './scales'

export interface SavedPriceScale {
  mode?: PriceMode
  inverted?: true
  /** Auto unticked: the range it holds. */
  frozen?: { min: number; max: number }
  /** The price one bar's width spans, kept as the time scale zooms. */
  lockRatio?: number
  /** Indicators on the price chart don't stretch its scale. */
  mainOnly?: true
}

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/** A kept price scale read back: what's valid, the defaults for the rest; undefined when it's all defaults. */
export function sanitizePriceScale(raw: unknown): SavedPriceScale | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const record = raw as Record<string, unknown>
  const frozen = record.frozen && typeof record.frozen === 'object' ? record.frozen as Record<string, unknown> : null
  const scale: SavedPriceScale = {
    ...(isPriceMode(record.mode) && record.mode !== 'regular' ? { mode: record.mode } : {}),
    ...(record.inverted === true ? { inverted: true } : {}),
    ...(frozen && finite(frozen.min) && finite(frozen.max) && frozen.max > frozen.min ? { frozen: { min: frozen.min, max: frozen.max } } : {}),
    ...(finite(record.lockRatio) && record.lockRatio > 0 ? { lockRatio: record.lockRatio } : {}),
    ...(record.mainOnly === true ? { mainOnly: true } : {}),
  }
  return Object.keys(scale).length > 0 ? scale : undefined
}
