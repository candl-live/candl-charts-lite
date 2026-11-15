import { describe, expect, it } from 'vitest'
import { arrowGeometry, arrowHeadSize, arrowLineTool } from './arrow-line'
import { callNames, clone, created, expectPersistence, MISS, renderCalls, roles } from './shapes-test-support'
import { frame, pointAt } from './test-support'

const surface = frame()
const at = (x: number, y: number) => pointAt(surface, x, y)
const round = (value: number) => Math.round(value * 1e3) / 1e3

function placed() {
  const drawing = created(arrowLineTool, surface, at(300, 300))
  drawing.b = at(400, 300)
  return drawing
}

describe('arrow', () => {
  it("is its own kind, not the pointer's", () => {
    expect(arrowLineTool.kind).toBe('arrow-line')
    expect(arrowLineTool.label).toBe('Arrow')
  })

  it('starts at a point and follows the pointer with its tip', () => {
    const drawing = created(arrowLineTool, surface, at(300, 300))
    expect(drawing).toMatchObject({ kind: 'arrow-line', a: at(300, 300), b: at(300, 300) })
    expect('fillColor' in drawing).toBe(false)
    arrowLineTool.updateDraft(drawing, at(400, 300), null)
    expect(drawing.b).toEqual(at(400, 300))
  })

  it('has size from 4px', () => {
    const drawing = created(arrowLineTool, surface, at(300, 300))
    drawing.b = at(303, 300)
    expect(arrowLineTool.hasSize(drawing, surface)).toBe(false)
    drawing.b = at(304, 300)
    expect(arrowLineTool.hasSize(drawing, surface)).toBe(true)
  })

  it('draws its head from the line width: 6 + 3 per px, opening ±0.42 rad', () => {
    expect(arrowHeadSize(1)).toBe(9)
    expect(arrowHeadSize(2)).toBe(12)
    const geometry = arrowGeometry({ x: 300, y: 300 }, { x: 400, y: 300 }, 2)
    const cos = 12 * Math.cos(0.42)
    const sin = 12 * Math.sin(0.42)
    expect(geometry?.head.map(({ x, y }) => ({ x: round(x), y: round(y) }))).toEqual([
      { x: 400, y: 300 },
      { x: round(400 - cos), y: round(300 + sin) },
      { x: round(400 - cos), y: round(300 - sin) },
    ])
    // The shaft stops 0.7 of a head short of the tip.
    expect(geometry?.shaftEnd).toEqual({ x: 391.6, y: 300 })
    expect(arrowGeometry({ x: 300, y: 300 }, { x: 300.5, y: 300 }, 2)).toBeNull()
  })

  it('has a handle at each end, each moving it', () => {
    const original = placed()
    expect(roles(arrowLineTool, surface, original)).toEqual(['a', 'b'])
    for (const role of ['a', 'b'] as const) {
      const drawing = clone(original)
      arrowLineTool.dragHandle(drawing, original, role, at(500, 100), at(500, 100))
      expect(drawing[role]).toEqual(at(500, 100))
    }
  })

  it('moves both ends', () => {
    const original = placed()
    const drawing = clone(original)
    arrowLineTool.move(drawing, original, 3_600_000, 10)
    expect(drawing.a).toEqual({ time: original.a.time + 3_600_000, price: original.a.price + 10 })
    expect(drawing.b).toEqual({ time: original.b.time + 3_600_000, price: original.b.price + 10 })
  })

  it('hits its line and its head', () => {
    const drawing = placed()
    expect(arrowLineTool.hitTest(drawing, surface, 350, 303)).toBe(true)
    expect(arrowLineTool.hitTest(drawing, surface, 350, 300 + MISS)).toBe(false)
    expect(arrowLineTool.hitTest(drawing, surface, 400 + MISS, 300)).toBe(false)
  })

  it('stores', () => {
    expectPersistence(arrowLineTool, placed(), ['a', 'b'])
  })

  it('renders a shaft and a filled head in the line colour', () => {
    const calls = renderCalls(arrowLineTool, surface, placed())
    expect(callNames(calls)).toEqual(['beginPath', 'moveTo', 'lineTo', 'stroke', 'beginPath', 'moveTo', 'lineTo', 'lineTo', 'closePath', 'fill'])
  })
})
