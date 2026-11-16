/**
 * How far the bar-index window moves when the series changes under it, so what is on screen stays where it is:
 *   - bars added AHEAD of the first (history paged in) push every bar right, and the window with them;
 *   - bars dropped from the FRONT (far history let go) pull every bar left, and the window with them;
 *   - bars added at the END move the window only if it is following the live edge, which then follows them.
 * Times are strictly increasing, as the series keeps them.
 */

/** How many of `times` fall before `boundary`. Binary search: this runs on every data update, and the series can be tens of thousands of bars deep. */
export function countTimesBefore(times: readonly number[], boundary: number): number {
  if (times.length === 0 || times[0] >= boundary) return 0
  let lo = 0
  let hi = times.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (times[mid] < boundary) lo = mid + 1
    else hi = mid
  }
  return lo
}

export interface ViewShift {
  /** Bars added ahead of the first. */
  prepended: number
  /** Bars taken off the front. */
  dropped: number
  /** Bars added at the end (a series cut short, with bars taken off its end, counts none). */
  appended: number
  /** What to add to the window's start and end. */
  shift: number
}

export function viewShiftFor(previous: readonly number[], next: readonly number[], following: boolean): ViewShift {
  if (previous.length === 0 || next.length === 0) return { prepended: 0, dropped: 0, appended: 0, shift: 0 }
  const prepended = countTimesBefore(next, previous[0])
  const dropped = countTimesBefore(previous, next[0])
  // The bars both have, then those only `next` has at its end.
  const kept = previous.length - dropped
  const appended = Math.max(0, next.length - prepended - kept)
  return { prepended, dropped, appended, shift: prepended - dropped + (following && appended > 0 ? appended : 0) }
}
