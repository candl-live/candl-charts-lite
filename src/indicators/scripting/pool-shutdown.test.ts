import { afterEach, describe, expect, it, vi } from 'vitest'
import { CancelledError, ScriptDataset, ScriptPool, releaseScriptPool, retainScriptPool } from './pool'

/** A worker that never answers: jobs stay running until the pool lets them go. */
class SilentWorker extends EventTarget {
  terminated = false
  postMessage(): void {}
  terminate(): void {
    this.terminated = true
  }
}

describe('stopping the indicator workers', () => {
  it('shutdown terminates every worker and rejects running and queued jobs as cancelled', async () => {
    const workers: SilentWorker[] = []
    const pool = new ScriptPool(2, () => {
      const worker = new SilentWorker()
      workers.push(worker)
      return worker as unknown as Worker
    })
    const dataset = new ScriptDataset()
    dataset.update([{ time: 0, open: 1, high: 2, low: 0, close: 1, volume: 1 }])
    const jobs = [0, 1, 2].map(() => pool.run({}, 'plot(close)', {}, dataset).catch((error: unknown) => error))
    expect(workers).toHaveLength(2)
    pool.shutdown()
    const outcomes = await Promise.all(jobs)
    expect(outcomes.every((outcome) => outcome instanceof CancelledError)).toBe(true)
    expect(workers.every((worker) => worker.terminated)).toBe(true)
  })

  describe('the page-wide pool', () => {
    afterEach(() => vi.unstubAllGlobals())

    it('starts its workers for the first chart and stops them when the last chart goes', async () => {
      const made: SilentWorker[] = []
      vi.stubGlobal('Worker', class extends SilentWorker {
        constructor() {
          super()
          made.push(this)
        }
      })
      const first = retainScriptPool()
      const second = retainScriptPool()
      expect(first).not.toBeNull()
      expect(second).toBe(first)
      const dataset = new ScriptDataset()
      dataset.update([{ time: 0, open: 1, high: 2, low: 0, close: 1, volume: 1 }])
      const job = first!.run({}, 'plot(close)', {}, dataset).catch((error: unknown) => error)
      expect(made).toHaveLength(1)
      releaseScriptPool()
      expect(made[0].terminated).toBe(false)
      releaseScriptPool()
      expect(made[0].terminated).toBe(true)
      expect(await job).toBeInstanceOf(CancelledError)
      // A chart after that gets a pool of its own.
      const next = retainScriptPool()
      expect(next).not.toBe(first)
      releaseScriptPool()
    })
  })
})
