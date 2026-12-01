import type { DataLoader } from './types'

const FIRST_WAIT_MS = 1_000
const LONGEST_WAIT_MS = 30_000
/** Past the feed's own wait, so the retry isn't a moment too early for it. */
const SLACK_MS = 50

export interface LoadWatchHost {
  /** The loader's subscribeBar threw. */
  subscribeFailed(error: unknown): void
  /** The wait after a failed load is over: ask again for the first load, or a page if the view still wants one. */
  retry(): void
}

/**
 * Stands between a chart and its data loader, to tell the chart what the feed
 * doesn't: that the live subscription threw. It also keeps the clock for a
 * load that failed: the feed won't ask again for a while (1 s, then 2, 4… up
 * to 30), and when that while is over this has the chart ask, without waiting
 * for the view to move.
 */
export class LoadWatch {
  /** Changes when the symbol, period or loader does: what an earlier request brings no longer counts. */
  private token = 0
  /** Pages that failed in a row. */
  private failures = 0
  private timer: ReturnType<typeof setTimeout> | undefined
  private disposed = false

  constructor(private readonly host: LoadWatchHost) {}

  /** A new symbol, period or loader. */
  reset(): void {
    this.token += 1
    this.settle()
  }

  dispose(): void {
    this.disposed = true
    this.reset()
  }

  /** A load answered: the run of failures is over. */
  succeeded(): void {
    this.settle()
  }

  /** A load failed: ask again once the feed's wait is over. */
  failed(): void {
    if (this.disposed) return
    this.failures += 1
    const ms = Math.min(LONGEST_WAIT_MS, FIRST_WAIT_MS * 2 ** (this.failures - 1)) + SLACK_MS
    if (this.timer !== undefined) clearTimeout(this.timer)
    const token = this.token
    this.timer = setTimeout(() => {
      this.timer = undefined
      if (token === this.token && !this.disposed) this.host.retry()
    }, ms)
  }

  given: DataLoader | null = null

  /** The loader as the feed should run it: the same calls, watched. */
  wrap(loader: DataLoader): DataLoader {
    this.given = loader
    const watched: DataLoader = {
      getBars: (params) => loader.getBars(params),
    }
    if (typeof loader.subscribeBar === 'function') {
      watched.subscribeBar = (params) => {
        try {
          loader.subscribeBar?.(params)
        } catch (error) {
          if (!this.disposed) this.host.subscribeFailed(error)
          throw error
        }
      }
    }
    if (typeof loader.unsubscribeBar === 'function') watched.unsubscribeBar = (params) => loader.unsubscribeBar?.(params)
    return watched
  }

  private settle(): void {
    this.failures = 0
    if (this.timer !== undefined) clearTimeout(this.timer)
    this.timer = undefined
  }
}
