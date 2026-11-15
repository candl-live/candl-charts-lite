import { describe, expect, it } from 'vitest'
import type { Candle } from '../../core/types'
import { resolvePosition } from './position-shared'

const MIN = 60_000
const bar = (minute: number, low: number, high: number, close = (low + high) / 2): Candle => ({ time: minute * MIN, open: close, high, low, close, volume: 1 })
type Box = Parameters<typeof resolvePosition>[0]
const long = (entry: number, stop: number, target: number, from = 0, to = 100): Box => ({
  kind: 'long-position', a: { time: from * MIN, price: entry }, b: { time: to * MIN, price: entry }, stop, target,
} as unknown as Box)
const short = (entry: number, stop: number, target: number): Box => ({ ...long(entry, stop, target), kind: 'short-position' } as unknown as Box)

describe('position outcome: the trade starts at the entry', () => {
  it('a long placed below the market waits for the entry before the target counts (the overnight repro)', () => {
    // Entry 96,818.59, stop 96,623.44, target 97,208.88; the first bar trades 97,528–97,857 (above the target).
    const box = long(96_818.59, 96_623.44, 97_208.88)
    const candles = [bar(0, 97_528, 97_857), bar(1, 97_300, 97_600)]
    expect(resolvePosition(box, candles)).toMatchObject({ waiting: true, entryTime: null, hit: null })
    // Later a bar comes down through the entry and also breaks the stop: a loss, not "TP hit".
    candles.push(bar(2, 96_420, 97_100))
    expect(resolvePosition(box, candles)).toMatchObject({ waiting: false, entryTime: 2 * MIN, hit: 'stop', hitTime: 2 * MIN })
  })

  it('after the fill, the first line touched decides it', () => {
    const box = long(100, 95, 110)
    const candles = [bar(0, 101, 104), bar(1, 99, 102), bar(2, 101, 108), bar(3, 104, 111)]
    expect(resolvePosition(box, candles)).toMatchObject({ entryTime: 1 * MIN, hit: 'target', hitTime: 3 * MIN })
  })

  it('a gap across the entry fills it at that bar', () => {
    const box = long(100, 90, 120, 1)
    // The bar before the box is wholly above; the box's first bar opens wholly below.
    const candles = [bar(0, 101, 103), bar(1, 96, 99), bar(2, 97, 99)]
    expect(resolvePosition(box, candles)).toMatchObject({ entryTime: 1 * MIN, hit: null, lastInBoxTime: 2 * MIN })
  })

  it('a short placed above the market waits too', () => {
    const box = short(110, 115, 100)
    const candles = [bar(0, 98, 105), bar(1, 99, 104)]
    expect(resolvePosition(box, candles)).toMatchObject({ waiting: true, hit: null, lastInBoxTime: null })
    candles.push(bar(2, 108, 111))
    expect(resolvePosition(box, candles)).toMatchObject({ entryTime: 2 * MIN, hit: null, lastInBoxTime: 2 * MIN })
  })

  it('a box wholly in the future isn’t waiting: nothing has traded there yet', () => {
    const box = long(100, 95, 110, 50, 60)
    expect(resolvePosition(box, [bar(0, 99, 101)])).toMatchObject({ waiting: false, entryTime: null, hit: null })
  })
})
