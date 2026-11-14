import { describe, expect, it } from 'vitest'
import { renko } from './series-model'

const bar = (time: number, close: number) => ({ time, open: close, high: close, low: close, close, volume: 1 })
const bricks = (closes: number[], size: number) => renko(closes.map((close, i) => bar(i * 60_000, close)), size)
  .map((brick) => `${brick.open}→${brick.close}`)

describe('Renko', () => {
  it('goes on with a one-box move but turns only on two', () => {
    // Up a box, back one (no brick), then a second box down: one down brick
    // from the up brick's open.
    expect(bricks([98_000, 98_500, 98_000, 97_500], 500)).toEqual(['98000→98500', '98000→97500'])
  })

  it('never draws a turn over the brick before it', () => {
    const closes = [100, 103, 101, 104, 99, 102, 98, 95, 97, 100, 103]
    const out = renko(closes.map((close, i) => bar(i * 60_000, close)), 1)
    for (let i = 1; i < out.length; i += 1) {
      const turned = (out[i].close > out[i].open) !== (out[i - 1].close > out[i - 1].open)
      if (turned) expect(out[i].open).toBe(out[i - 1].open)
      else expect(out[i].open).toBe(out[i - 1].close)
    }
  })
})
