import { describe, expect, it } from 'vitest'
import type { Candle } from '../core/types'
import { drawCandles, type CandleStyle } from './candles'
import { PriceScale, TimeScale } from './scales'
import { THEMES } from './themes'

// Chart settings > Symbol: a candle's body, borders and wick, each
// on or off in its own colours, and up or down by its open or the close before.

const UP = '#089981'
const DOWN = '#f23645'
const colors = { ...THEMES.dark, up: UP, down: DOWN }
const style: CandleStyle = { body: true, borders: true, wick: true, borderUp: UP, borderDown: DOWN, wickUp: UP, wickDown: DOWN, byPrevClose: false }

/** The fills drawn, as "colour x y w h". */
function draw(candles: Candle[], overrides: Partial<CandleStyle> | null): string[] {
  const ts = new TimeScale()
  ts.setTimes(candles.map((candle) => candle.time))
  ts.plotWidth = 200
  ts.view = { start: 0, end: candles.length }
  const scale = new PriceScale(0, 200, 0, 200)
  const fills: string[] = []
  const state: Record<string | symbol, unknown> = {}
  const ctx = new Proxy(state, {
    get: (target, key) => (key === 'fillRect' ? (x: number, y: number, w: number, h: number) => { fills.push(`${String(target.fillStyle)} ${x} ${y} ${w} ${h}`) } : key in target ? target[key] : () => undefined),
    set: (target, key, value) => { target[key] = value; return true },
  }) as unknown as CanvasRenderingContext2D
  drawCandles(ctx, candles, 0, candles.length - 1, ts, scale, colors, undefined, overrides === null ? undefined : { ...style, ...overrides })
  return fills
}

const HOUR = 3_600_000
const candle = (index: number, open: number, close: number): Candle => ({ time: index * HOUR, open, close, high: Math.max(open, close) + 20, low: Math.min(open, close) - 20, volume: 1 })

describe('a candle’s parts', () => {
  const up = [candle(0, 100, 140)]

  it('by default: the wick, then the body over it', () => {
    expect(draw(up, null).map((fill) => fill.split(' ')[0])).toEqual([UP, UP])
  })

  it('with the settings’ parts all on in the same colours: the wick above and below the body, the body', () => {
    const fills = draw(up, {})
    expect(fills.map((fill) => fill.split(' ')[0])).toEqual([UP, UP, UP])
  })

  it('a border of its own colour, around the body', () => {
    const fills = draw(up, { borderUp: '#ffffff' })
    expect(fills.filter((fill) => fill.startsWith('#ffffff'))).toHaveLength(4)
  })

  it('no body: only the border and the wick, nothing filled inside', () => {
    const fills = draw(up, { body: false })
    // The wick above and below, and the border's four sides.
    expect(fills).toHaveLength(6)
  })

  it('no wick, no borders: just the body', () => {
    expect(draw(up, { wick: false, borders: false })).toHaveLength(1)
  })

  it('the wick in its own colour', () => {
    const fills = draw(up, { wickUp: '#123456' })
    expect(fills.filter((fill) => fill.startsWith('#123456'))).toHaveLength(2)
  })
})

describe('Colour bars based on previous close', () => {
  // The second candle closes under its open (down) but over the first's close (up).
  const candles = [candle(0, 100, 120), candle(1, 140, 130)]

  it('off: the second is down, against its own open', () => {
    expect(draw(candles, { wick: false, borders: false }).map((fill) => fill.split(' ')[0])).toEqual([UP, DOWN])
  })

  it('on: the second is up, against the close before', () => {
    expect(draw(candles, { wick: false, borders: false, byPrevClose: true }).map((fill) => fill.split(' ')[0])).toEqual([UP, UP])
  })
})
