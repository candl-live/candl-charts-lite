/** Which chart intervals something shows on, band by band (seconds to months). */

/** Resolution buckets a chart interval classifies into. 'ticks' and 'ranges'
 *  are plain on/off: no interval classifies into them, so they are satisfied
 *  whenever on. */
export type ResolutionBand = 'seconds' | 'minutes' | 'hours' | 'days' | 'weeks' | 'months'

export interface ResolutionVisibilityRange {
  on: boolean
  min: number
  max: number
}

export interface ResolutionVisibility {
  ticks: boolean
  seconds: ResolutionVisibilityRange
  minutes: ResolutionVisibilityRange
  hours: ResolutionVisibilityRange
  days: ResolutionVisibilityRange
  weeks: ResolutionVisibilityRange
  months: ResolutionVisibilityRange
  ranges: boolean
}

export const RESOLUTION_BAND_LABELS: Record<ResolutionBand, string> = {
  seconds: 'Seconds',
  minutes: 'Minutes',
  hours: 'Hours',
  days: 'Days',
  weeks: 'Weeks',
  months: 'Months',
}

/** [min, max] bounds each band's count can range over, e.g. a hint of "23h"
 *  chart intervals never exceeding 24. */
export const RESOLUTION_BAND_BOUNDS: Record<ResolutionBand, { min: number; max: number }> = {
  seconds: { min: 1, max: 59 },
  minutes: { min: 1, max: 59 },
  hours: { min: 1, max: 24 },
  days: { min: 1, max: 366 },
  weeks: { min: 1, max: 52 },
  months: { min: 1, max: 12 },
}

export function defaultResolutionVisibility(): ResolutionVisibility {
  const range = (band: ResolutionBand): ResolutionVisibilityRange => ({ on: true, ...RESOLUTION_BAND_BOUNDS[band] })
  return {
    ticks: true,
    seconds: range('seconds'),
    minutes: range('minutes'),
    hours: range('hours'),
    days: range('days'),
    weeks: range('weeks'),
    months: range('months'),
    ranges: true,
  }
}

const MS = { second: 1000, minute: 60_000, hour: 3_600_000, day: 86_400_000 }
const WEEK_MS = MS.day * 7
const MONTH_MS = MS.day * 30

/** Classifies a chart interval (ms) into a resolution band + its count within
 *  that band, e.g. a 4-hour interval -> { band: 'hours', count: 4 }. */
export function classifyIntervalMs(intervalMs: number): { band: ResolutionBand; count: number } {
  if (intervalMs < MS.minute) return { band: 'seconds', count: Math.max(1, Math.round(intervalMs / MS.second)) }
  if (intervalMs < MS.hour) return { band: 'minutes', count: Math.max(1, Math.round(intervalMs / MS.minute)) }
  if (intervalMs < MS.day) return { band: 'hours', count: Math.max(1, Math.round(intervalMs / MS.hour)) }
  if (intervalMs < WEEK_MS) return { band: 'days', count: Math.max(1, Math.round(intervalMs / MS.day)) }
  if (intervalMs < MONTH_MS) return { band: 'weeks', count: Math.max(1, Math.round(intervalMs / WEEK_MS)) }
  return { band: 'months', count: Math.max(1, Math.round(intervalMs / MONTH_MS)) }
}

export function isResolutionVisible(visibility: ResolutionVisibility, intervalMs: number): boolean {
  const { band, count } = classifyIntervalMs(intervalMs)
  const range = visibility[band]
  return range.on && count >= range.min && count <= range.max
}

function isResolutionRange(value: unknown): value is ResolutionVisibilityRange {
  if (!value || typeof value !== 'object') return false
  const range = value as Record<string, unknown>
  return typeof range.on === 'boolean' && typeof range.min === 'number' && typeof range.max === 'number'
}

export function isResolutionVisibility(value: unknown): value is ResolutionVisibility {
  if (!value || typeof value !== 'object') return false
  const visibility = value as Record<string, unknown>
  return typeof visibility.ticks === 'boolean'
    && typeof visibility.ranges === 'boolean'
    && isResolutionRange(visibility.seconds)
    && isResolutionRange(visibility.minutes)
    && isResolutionRange(visibility.hours)
    && isResolutionRange(visibility.days)
    && isResolutionRange(visibility.weeks)
    && isResolutionRange(visibility.months)
}
