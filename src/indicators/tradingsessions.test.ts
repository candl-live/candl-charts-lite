import { describe, expect, it } from 'vitest'
import type { Candle } from '../core/types'
import { getIndicator } from './index'
import { defaultParams } from './runtime'

// Two days of 15m bars around 206, each price carried to eight decimals as a vendor's averaged prices are
// (NVDA's 206.32470790), and a step of a cent at most.
const START = Date.UTC(2026, 10, 3)
const noisy: Candle[] = Array.from({ length: 192 }, (_, i) => {
  const base = 206 + Math.sin(i / 9) * 3
  const jitter = (k: number) => Math.round((base + k + ((i * 7919 + k * 104729) % 997) / 1e8) * 1e8) / 1e8
  return { time: START + i * 15 * 60_000, open: jitter(0), high: jitter(0.6), low: jitter(-0.6), close: jitter(0.1), volume: 1000 }
})

describe('Trading Sessions on prices with no step', () => {
  it('counts the range in cents, not in hundred-millionths', () => {
    const def = getIndicator('tradingsessions')!
    const labels = def.run!(noisy, defaultParams(def)).shapes?.labels ?? []
    expect(labels.length).toBeGreaterThan(0)
    for (const label of labels) {
      const [range, avg] = label.text.split('\n')
      // A range of a few dollars: some hundreds of cents, two decimals.
      expect(range).toMatch(/^Range: \d{2,4}\.\d{2}$/)
      expect(avg).toMatch(/^Avg: 2\d\d\.\d{2}$/)
    }
  })
})
