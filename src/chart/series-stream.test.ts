import { describe, expect, it } from 'vitest'
import type { Candle } from '../core/types'
import { resolveBox, type BoxChartType, type ResolvedBox } from './box-settings'
import { CHART_TYPE_GROUPS, type ChartType } from './chart-types'
import { SeriesStream, buildSeriesModel, type SeriesModel } from './series-model'
import { kagiWalk, lineBreakWalk, pointFigureWalk, rangeWalk, renkoWalk } from './series-walks'

// A live price changes the last candle or adds one. The series takes that one
// candle; what it holds then is what building it from every candle would give.

const MINUTE = 60_000
const T0 = Date.UTC(2026, 0, 5, 9, 0, 0)
const TYPES = CHART_TYPE_GROUPS.flatMap((group) => group.options.map(([type]) => type as ChartType))
const BOXED: readonly BoxChartType[] = ['renko', 'range', 'kagi', 'pnf', 'linebreak']

/** A repeatable random number source. */
function random(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

function nextCandle(next: () => number, time: number, open: number, swing: number): Candle {
  const close = Math.max(1, open + (next() - 0.5) * swing)
  const high = Math.max(open, close) + next() * swing * 0.3
  const low = Math.max(0.5, Math.min(open, close) - next() * swing * 0.3)
  return { time, open, high, low, close, volume: 10 + Math.floor(next() * 90), buyVolume: next() > 0.5 ? Math.floor(next() * 10) : undefined }
}

function history(next: () => number, count: number, swing: number): Candle[] {
  const out: Candle[] = []
  let price = 100
  for (let i = 0; i < count; i += 1) {
    const candle = nextCandle(next, T0 + i * MINUTE, price, swing)
    out.push(candle)
    price = candle.close
  }
  return out
}

/** What the model holds, without the source (the stream reads it in place; a build copies it). */
function held(model: SeriesModel): Omit<SeriesModel, 'source'> {
  const { source: _source, ...rest } = model
  return JSON.parse(JSON.stringify(rest)) as Omit<SeriesModel, 'source'>
}

function boxOf(type: ChartType, candles: readonly Candle[]): ResolvedBox | undefined {
  return (BOXED as readonly string[]).includes(type) ? resolveBox(type as BoxChartType, undefined, candles) : undefined
}

/** Runs `steps` live changes through a stream and checks each against a build from every candle. */
function runTicks(type: ChartType, seed: number, start: number, steps: number, swing: number): { carried: number; rebuilt: number } {
  const next = random(seed)
  const source = history(next, start, swing)
  const box = boxOf(type, source)
  let stream = new SeriesStream(type, source, [], box)
  let carried = 0
  let rebuilt = 0
  for (let step = 0; step < steps; step += 1) {
    const last = source[source.length - 1]
    let ok: boolean
    if (next() < 0.25) {
      source.push(nextCandle(next, last.time + MINUTE, last.close, swing))
      ok = stream.appended()
    } else {
      source[source.length - 1] = nextCandle(next, last.time, last.open, swing)
      ok = stream.replacedLast()
    }
    if (ok) carried += 1
    else {
      rebuilt += 1
      stream = new SeriesStream(type, source, [], box)
    }
    expect(held(stream.model)).toEqual(held(buildSeriesModel(type, source, [], box)))
  }
  return { carried, rebuilt }
}

describe('a series kept up to date by the live candle', () => {
  for (const type of TYPES) {
    it(`${type}: each tick gives what building from every candle gives`, () => {
      for (const seed of [1, 2, 3]) {
        const { carried, rebuilt } = runTicks(type, seed, 40 + seed * 7, 160, seed === 3 ? 30 : 6)
        // The point of it: nearly every tick is taken without building again.
        expect(carried).toBeGreaterThan(rebuilt * 4)
      }
    })
  }

  it('starts from nothing, one candle and two', () => {
    for (const type of TYPES) for (const start of [1, 2]) runTicks(type, 9, start, 40, 12)
    for (const type of TYPES) {
      const source: Candle[] = []
      const stream = new SeriesStream(type, source, [], undefined)
      expect(stream.replacedLast()).toBe(false)
      source.push({ time: T0, open: 1, high: 2, low: 1, close: 2, volume: 1 })
      // With nothing held there is no walk to carry on: a plain type takes the candle, a re-binned one asks to be built.
      if (!stream.appended()) expect((BOXED as readonly string[]).includes(type)).toBe(true)
    }
  })

  it('draws the candles themselves, not a copy, for the types that show them as they are', () => {
    const source = history(random(4), 20, 5)
    const stream = new SeriesStream('candles', source)
    expect(stream.model.candles).toBe(source)
    const times = stream.model.times
    source[source.length - 1] = { ...source[source.length - 1], close: 1 }
    expect(stream.replacedLast()).toBe(true)
    expect(stream.model.candles).toBe(source)
    expect(stream.model.times).toBe(times)
    // A build on its own still copies what it's given.
    expect(buildSeriesModel('candles', source).candles).not.toBe(source)
  })

  it('asks to be built again once a capped walk lets its oldest rows go', () => {
    const source = history(random(5), 60, 40)
    const size = 0.5
    const renko = renkoWalk(source[0], size, 20)
    const range = rangeWalk(source[0], size, 20)
    for (const candle of source.slice(1)) {
      renko.feed(candle)
      range.feed(candle)
    }
    range.settle()
    expect(renko.resumable()).toBe(false)
    expect(range.resumable()).toBe(false)
  })

  it('takes a walk back to its mark as often as asked', () => {
    const source = history(random(6), 80, 20)
    const walks = [renkoWalk(source[0], 3), rangeWalk(source[0], 3), lineBreakWalk(source[0], 3), kagiWalk(source[0], 3), pointFigureWalk(source[0], 3)]
    for (const walk of walks) {
      for (const candle of source.slice(1, 60)) walk.feed(candle)
      walk.settle()
      const rewind = walk.mark()
      const outcomes: string[] = []
      for (const candle of [source[60], source[70], source[60]]) {
        rewind()
        walk.feed(candle)
        walk.settle()
        outcomes.push(JSON.stringify(walk.rows))
      }
      expect(outcomes[2]).toBe(outcomes[0])
    }
  })
})
