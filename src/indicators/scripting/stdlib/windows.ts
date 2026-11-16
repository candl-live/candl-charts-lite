/**
 * What the window functions of `ta` share: a series read as plain numbers, and a window kept in order as it slides.
 * Pure, like the rest of the library.
 */

/** `src` as numbers, NaN where a bar has no value: a loop over it reads each element without checking what it is. */
export function dense(src: ArrayLike<number | null | undefined>): Float64Array {
  const n = src.length
  const out = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const value = src[i]
    out[i] = typeof value === 'number' && Number.isFinite(value) ? value : Number.NaN
  }
  return out
}

/**
 * The values of a sliding window, kept sorted: one value in and one out a bar, each a binary search and a short
 * move, instead of sorting the whole window again on every bar.
 */
export class SortedWindow {
  private readonly values: Float64Array
  private count = 0

  constructor(capacity: number) {
    this.values = new Float64Array(capacity + 1)
  }

  get size(): number {
    return this.count
  }

  clear(): void {
    this.count = 0
  }

  /** How many of the values are less than or equal to `value` (also where `value` goes in, after its equals). */
  countAtMost(value: number): number {
    let lo = 0
    let hi = this.count
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (this.values[mid] <= value) lo = mid + 1
      else hi = mid
    }
    return lo
  }

  insert(value: number): void {
    const at = this.countAtMost(value)
    this.values.copyWithin(at + 1, at, this.count)
    this.values[at] = value
    this.count += 1
  }

  /** Takes out one `value`, which must be in the window. */
  remove(value: number): void {
    let lo = 0
    let hi = this.count
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (this.values[mid] < value) lo = mid + 1
      else hi = mid
    }
    this.values.copyWithin(lo, lo + 1, this.count)
    this.count -= 1
  }

  /** The value at `rank` (0: the smallest). */
  at(rank: number): number {
    return this.values[rank]
  }
}
