import type { Period, PeriodType } from './types'

const UNIT_MS: Record<PeriodType, number> = {
  second: 1_000,
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
  week: 7 * 86_400_000,
  // Months and years vary in length; these are the nominal lengths the chart
  // uses for spacing and the bar countdown, not for placing bars.
  month: 30 * 86_400_000,
  year: 365 * 86_400_000,
}

/** A period's bar length in milliseconds, or null when the period isn't one. */
export function periodMs(period: Period): number | null {
  const unit = UNIT_MS[period.type]
  if (unit === undefined || !Number.isInteger(period.span) || period.span < 1) return null
  return unit * period.span
}

export function isPeriod(value: unknown): value is Period {
  return typeof value === 'object' && value !== null && periodMs(value as Period) !== null
}
