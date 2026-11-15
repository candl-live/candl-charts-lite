import { describe, expect, it } from 'vitest'
import type { Candle } from '../../core/types'
import type { AnchoredVwapDrawing } from '../types'
import { anchoredVwapTool, cachedAnchoredVwap } from './anchored-vwap'
import { renderTexts } from './box-tool-test-support'
import { LINE_HIT_RADIUS } from './shared'
import { anchoredVwap } from './smart-math'
import { candles, frame, newBase, newLayer, times } from './test-support'

// Anchored on candle 37 (x 750). Its last three candles' typical prices
// (high + low + close) / 3 are 905/3, 890/3 and 908/3, on volumes 47, 48, 49:
//   VWAP 905/3, then (905·47 + 890·48) / (3·95) = 85255/285,
//   then (85255 + 908·49) / (3·144) = 129747/432.
const VWAP = [905 / 3, 85255 / 285, 129747 / 432]
const ANCHOR = { time: times[37], price: 250 }

function anchored(anchor = ANCHOR): AnchoredVwapDrawing {
  return anchoredVwapTool.create(newBase(), anchor, { intervalMs: 3_600_000, frame: frame(), x: 750 })
}

describe('anchored VWAP', () => {
  it('is placed whole by one press, anchored where it was pressed', () => {
    const drawing = anchored()
    expect(anchoredVwapTool.placement).toBe('press')
    expect(drawing).toMatchObject({ id: 'd1', kind: 'anchored-vwap', anchor: ANCHOR, lineColor: '#2962ff' })
    anchoredVwapTool.updateDraft(drawing, { time: times[30], price: 300 }, null)
    expect(drawing.anchor).toEqual({ time: times[30], price: 300 })
  })

  it('always has size: one press is the whole drawing', () => {
    expect(anchoredVwapTool.hasSize(anchored(), frame())).toBe(true)
  })

  it('computes the VWAP and its σ from the anchor candle', () => {
    const series = anchoredVwap(candles, times[37] + 1_000_000)
    expect(series?.start).toBe(37)
    expect(series?.vwap).toHaveLength(3)
    series?.vwap.forEach((value, k) => expect(value).toBeCloseTo(VWAP[k], 10))
    // σ: one price so far, then two 5 apart weighted 47:48, then three.
    expect(series?.sigma[0]).toBe(0)
    expect(series?.sigma[1]).toBeCloseTo(Math.sqrt(47 * 48 * 25) / 95, 10)
    const deviations = [905 / 3, 890 / 3, 908 / 3].map((price, index) => [47, 48, 49][index] * (price - VWAP[2]) ** 2)
    expect(series?.sigma[2]).toBeCloseTo(Math.sqrt(deviations.reduce((sum, value) => sum + value, 0) / 144), 10)
    expect(anchoredVwap([], times[0])).toBeNull()
  })

  it('averages typical price while no volume has traded', () => {
    const quiet: Candle[] = [
      { time: times[0], open: 10, high: 12, low: 8, close: 10, volume: 0 },
      { time: times[1], open: 10, high: 15, low: 9, close: 12, volume: 0 },
    ]
    expect([...anchoredVwap(quiet, times[0])!.vwap]).toEqual([10, 11])
  })

  it('has its handle on the VWAP’s first point, and at the anchor without candles', () => {
    expect(anchoredVwapTool.handles(anchored(), frame(), { candles })).toEqual([{ x: 750, y: 600 - VWAP[0], role: 'a' }])
    expect(anchoredVwapTool.handles(anchored(), frame())).toEqual([{ x: 750, y: 350, role: 'a' }])
  })

  it('re-anchors by its handle and moves by its anchor', () => {
    const dragged = anchored()
    const to = { time: times[30], price: 310 }
    anchoredVwapTool.dragHandle(dragged, anchored(), 'a', to, ANCHOR)
    expect(dragged.anchor).toEqual(to)
    const moved = anchored()
    anchoredVwapTool.move(moved, anchored(), -3 * 3_600_000, 4)
    expect(moved.anchor).toEqual({ time: times[34], price: 254 })
  })

  it('is hit on its line, not twice the hit radius off it or before the anchor', () => {
    const surface = frame()
    const data = { candles }
    const lineY = 600 - VWAP[1]
    expect(anchoredVwapTool.hitTest(anchored(), surface, 770, lineY, data)).toBe(true)
    expect(anchoredVwapTool.hitTest(anchored(), surface, 770, lineY - 2 * LINE_HIT_RADIUS, data)).toBe(false)
    expect(anchoredVwapTool.hitTest(anchored(), surface, 770, lineY + 2 * LINE_HIT_RADIUS, data)).toBe(false)
    expect(anchoredVwapTool.hitTest(anchored(), surface, 750 - 2 * LINE_HIT_RADIUS, 600 - VWAP[0], data)).toBe(false)
    // Without the candles, only its anchor.
    expect(anchoredVwapTool.hitTest(anchored(), surface, 750, 350)).toBe(true)
    expect(anchoredVwapTool.hitTest(anchored(), surface, 770, lineY)).toBe(false)
  })

  it('stores its anchor and rejects a record missing or mistyping it', () => {
    const stored = JSON.parse(JSON.stringify(anchored())) as Record<string, unknown>
    expect(anchoredVwapTool.isPersisted(stored)).toBe(true)
    const missing = { ...stored }
    delete missing.anchor
    expect(anchoredVwapTool.isPersisted(missing)).toBe(false)
    expect(anchoredVwapTool.isPersisted({ ...stored, anchor: 'x' })).toBe(false)
    expect(anchoredVwapTool.isPersisted({ ...stored, anchor: { time: 'x', price: 1 } })).toBe(false)
    // A stored VWAP with no settings normalizes to itself.
    const vwap = stored as unknown as AnchoredVwapDrawing
    expect(anchoredVwapTool.normalize?.(vwap)).toBe(vwap)
    expect(anchoredVwapTool.applyStylePatch).toBeUndefined()
  })

  it('reads its newest value', () => {
    expect(renderTexts(anchoredVwapTool, anchored())).toEqual(['AVWAP 300.34'])
    // Anchored on the newest candle it's a dot, still labelled.
    expect(renderTexts(anchoredVwapTool, anchored({ time: times[39], price: 0 }))).toEqual(['AVWAP 302.67'])
  })

  it('computes once, until its anchor’s time or the candles change', () => {
    const drawing = anchored()
    const first = cachedAnchoredVwap(drawing, candles)
    renderTexts(anchoredVwapTool, drawing)
    expect(cachedAnchoredVwap(drawing, candles)).toBe(first)
    // Its price doesn't matter to the VWAP.
    drawing.anchor = { ...drawing.anchor, price: 260 }
    expect(cachedAnchoredVwap(drawing, candles)).toBe(first)
    const next: Candle = { ...candles[39], time: times[39] + 3_600_000 }
    const grown = cachedAnchoredVwap(drawing, [...candles, next])
    expect(grown).not.toBe(first)
    expect(grown?.vwap).toHaveLength(4)
    expect(cachedAnchoredVwap(drawing, [...candles, { ...next, close: next.close + 1 }])).not.toBe(grown)
    drawing.anchor = { ...drawing.anchor, time: times[36] }
    expect(cachedAnchoredVwap(drawing, candles)).not.toBe(first)
  })

  it('keeps one result per window when windows on one instrument share the drawing', () => {
    const drawing = anchored()
    const otherWindow = candles.slice(10)
    const here = cachedAnchoredVwap(drawing, candles)
    const there = cachedAnchoredVwap(drawing, otherWindow)
    expect(there).not.toBe(here)
    expect(cachedAnchoredVwap(drawing, candles)).toBe(here)
    expect(cachedAnchoredVwap(drawing, otherWindow)).toBe(there)
  })

  it('is placed through the layer by one press', () => {
    const { layer } = newLayer()
    layer.setTool('anchored-vwap')
    layer.pointerDown(750, 300)
    layer.pointerUp(750, 300)
    expect(layer.getSelected()).toMatchObject({ kind: 'anchored-vwap', anchor: { time: times[37], price: 300 } })
  })
})
