import { describe, expect, it } from 'vitest'
import type { SmartLevelDrawing } from '../types'
import { renderTexts } from './box-tool-test-support'
import { LINE_HIT_RADIUS } from './shared'
import { cachedTouches, SMART_LEVEL_HEIGHT_PERCENT, smartLevelTool, touchesLabel } from './smart-level'
import { countTouches, smartLevelZone } from './smart-math'
import { candles, frame, newBase, newLayer, times } from './test-support'

// A level at 316 is 0.4% tall: 315.368 to 316.632 (y 283.368 to 284.632).
const ANCHOR = { time: times[5], price: 316 }

function level(anchor = ANCHOR): SmartLevelDrawing {
  return smartLevelTool.create(newBase(), anchor, { intervalMs: 3_600_000, frame: frame(), x: 110 })
}

describe('smart level', () => {
  it('is placed whole by one press, 0.4% of its price tall', () => {
    const drawing = level()
    expect(smartLevelTool.placement).toBe('press')
    expect(drawing).toMatchObject({ id: 'd1', kind: 'smart-level', anchor: ANCHOR, heightPercent: 0.4 })
    expect(SMART_LEVEL_HEIGHT_PERCENT).toBe(0.4)
    smartLevelTool.updateDraft(drawing, { time: times[6], price: 300 }, null)
    expect(drawing.anchor).toEqual({ time: times[6], price: 300 })
  })

  it('always has size: one press is the whole drawing', () => {
    expect(smartLevelTool.hasSize(level(), frame())).toBe(true)
  })

  it('counts separate touches of its zone', () => {
    const zone = smartLevelZone(316, 0.4)
    expect(zone.low).toBeCloseTo(315.368, 10)
    expect(zone.high).toBeCloseTo(316.632, 10)
    // Candles 8, 11, 13 | 18 | 26, 29, 31 | 36 reach it; runs under 3 quiet bars apart count once.
    expect(countTouches(candles, zone.low, zone.high)).toBe(4)
    // At 286: 0 | 5 | 10, 12, 15 | 23 | 28, 30, 33.
    const low = smartLevelZone(286, 0.4)
    expect(countTouches(candles, low.low, low.high)).toBe(5)
    expect(countTouches(candles, 400, 401)).toBe(0)
  })

  it('reads its touches and its price, with a star from 5 touches', () => {
    expect(renderTexts(smartLevelTool, level())).toEqual(['4 touches', '316.00'])
    expect(renderTexts(smartLevelTool, level({ time: times[5], price: 286 }))).toEqual(['★ 5 touches', '286.00'])
    expect(touchesLabel(1)).toBe('1 touch')
  })

  it('has one handle, at its anchor, that moves it', () => {
    expect(smartLevelTool.handles(level(), frame())).toEqual([{ x: 110, y: 284, role: 'a' }])
    const dragged = level()
    smartLevelTool.dragHandle(dragged, level(), 'a', { time: times[9], price: 290 }, ANCHOR)
    expect(dragged.anchor).toEqual({ time: times[9], price: 290 })
    const moved = level()
    smartLevelTool.move(moved, level(), 3_600_000, -6)
    expect(moved.anchor).toEqual({ time: times[6], price: 310 })
    expect(moved.heightPercent).toBe(0.4)
  })

  it('is hit across the chart in its zone, not twice the hit radius off it', () => {
    const surface = frame()
    expect(smartLevelTool.hitTest(level(), surface, 900, 284)).toBe(true)
    expect(smartLevelTool.hitTest(level(), surface, 5, 284)).toBe(true)
    expect(smartLevelTool.hitTest(level(), surface, 900, 284 - 2 * LINE_HIT_RADIUS)).toBe(false)
    expect(smartLevelTool.hitTest(level(), surface, 900, 284 + 2 * LINE_HIT_RADIUS)).toBe(false)
  })

  it('stores its anchor and height, and rejects a record missing or mistyping either', () => {
    const stored = JSON.parse(JSON.stringify(level())) as Record<string, unknown>
    expect(smartLevelTool.isPersisted(stored)).toBe(true)
    for (const key of ['anchor', 'heightPercent']) {
      const missing = { ...stored }
      delete missing[key]
      expect(smartLevelTool.isPersisted(missing)).toBe(false)
      expect(smartLevelTool.isPersisted({ ...stored, [key]: 'x' })).toBe(false)
    }
    expect(smartLevelTool.isPersisted({ ...stored, anchor: { time: times[1], price: null } })).toBe(false)
    expect(smartLevelTool.isPersisted({ ...stored, heightPercent: 0 })).toBe(false)
    expect(smartLevelTool.isPersisted({ ...stored, heightPercent: -1 })).toBe(false)
    expect(smartLevelTool.isPersisted({ ...stored, heightPercent: Number.NaN })).toBe(false)
    // A stored level with no settings normalizes to itself.
    const plain = stored as unknown as SmartLevelDrawing
    expect(smartLevelTool.normalize?.(plain)).toBe(plain)
  })

  it('counts once, until its zone or the candles change', () => {
    const drawing = level()
    const counted: number[] = []
    const candlesSeen = new Proxy(candles, {
      get(target, prop, receiver) {
        if (prop === '3') counted.push(1)
        return Reflect.get(target, prop, receiver)
      },
    })
    expect(cachedTouches(drawing, candlesSeen)).toBe(4)
    expect(counted).toHaveLength(1)
    renderTexts(smartLevelTool, drawing, { candles: candlesSeen, precision: 2, isSelected: () => false, isHovered: () => false })
    expect(counted).toHaveLength(1)
    // Its time doesn't move the zone.
    drawing.anchor = { ...drawing.anchor, time: times[20] }
    cachedTouches(drawing, candlesSeen)
    expect(counted).toHaveLength(1)
    drawing.anchor = { ...drawing.anchor, price: 286 }
    expect(cachedTouches(drawing, candlesSeen)).toBe(5)
    expect(counted).toHaveLength(2)
    expect(cachedTouches(drawing, [...candles, { ...candles[39], time: times[39] + 3_600_000, low: 280, high: 290 }])).toBe(6)
  })

  it('is placed through the layer by one press', () => {
    const { layer } = newLayer()
    layer.setTool('smart-level')
    layer.pointerDown(110, 284)
    layer.pointerUp(110, 284)
    expect(layer.getSelected()).toMatchObject({ kind: 'smart-level', anchor: { time: times[5], price: 316 }, heightPercent: 0.4 })
  })
})
