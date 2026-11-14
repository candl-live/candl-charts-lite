/**
 * Time-frame labels a script may name: the presets (1m, 3m, 5m, 15m, 30m, 1H,
 * 4H, 1D, 1W, 1M) or a custom count of minutes, hours or days (45m, 2H, 3D),
 * up to 30 days.
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

const PRESETS: Readonly<Record<string, number>> = {
  '1m': MINUTE,
  '3m': 3 * MINUTE,
  '5m': 5 * MINUTE,
  '15m': 15 * MINUTE,
  '30m': 30 * MINUTE,
  '1H': HOUR,
  '4H': 4 * HOUR,
  '1D': DAY,
  '1W': 7 * DAY,
  '1M': 30 * DAY,
}

const CUSTOM_PATTERN = /^(\d{1,3})([mHD])$/

export interface TimeframeSpec {
  label: string
  /** Length of one bar. */
  intervalMs: number
}

/** A label's bar length, or null when it isn't a time frame. */
export function resolveTimeframe(label: string): TimeframeSpec | null {
  const preset = PRESETS[label]
  if (preset !== undefined) return { label, intervalMs: preset }
  const match = CUSTOM_PATTERN.exec(label)
  if (!match) return null
  const amount = Number(match[1])
  if (!Number.isInteger(amount) || amount < 1 || amount > 999) return null
  const intervalMs = amount * (match[2] === 'm' ? MINUTE : match[2] === 'H' ? HOUR : DAY)
  return intervalMs > 30 * DAY ? null : { label, intervalMs }
}
