const DAY = 86_400_000

/** An intraday bar length that doesn't divide a day: its bars restart at midnight UTC. */
export function restartsDaily(bucketMs: number): boolean {
  return bucketMs > 0 && bucketMs < DAY && DAY % bucketMs !== 0
}
