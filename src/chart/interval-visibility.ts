/**
 * Which chart intervals a drawing or an indicator shows on, relative to an
 * anchor interval: the chart's interval when the option was chosen (or, for
 * an Elliott wave left on its default, the one it was drawn on).
 */
export type IntervalVisibility = 'current-and-above' | 'current-and-below' | 'current-only' | 'all'

export const INTERVAL_VISIBILITY_LABELS: Record<IntervalVisibility, string> = {
  'current-and-above': 'Current interval and above',
  'current-and-below': 'Current interval and below',
  'current-only': 'Current interval only',
  all: 'All intervals',
}

/** The order the menus list them in. */
export const INTERVAL_VISIBILITY_OPTIONS: readonly IntervalVisibility[] = ['all', 'current-only', 'current-and-above', 'current-and-below']

export function isIntervalVisibility(value: unknown): value is IntervalVisibility {
  return value === 'all' || value === 'current-only' || value === 'current-and-above' || value === 'current-and-below'
}

/** Whether something set to `visibility` (anchored at `anchorMs`) shows on a chart at `currentMs`. */
export function isIntervalVisible(visibility: IntervalVisibility | undefined, anchorMs: number | undefined, currentMs: number): boolean {
  if (visibility === undefined || visibility === 'all' || anchorMs === undefined) return true
  switch (visibility) {
    case 'current-only': return currentMs === anchorMs
    case 'current-and-above': return currentMs >= anchorMs
    case 'current-and-below': return currentMs <= anchorMs
  }
}
