import { describe, expect, it } from 'vitest'
import type {
  CrossLineDrawing,
  ExtendedLineDrawing,
  HorizontalRayDrawing,
  InfoLineDrawing,
  RayDrawing,
  TrendAngleDrawing,
} from '../types'
import { crossLineTool } from './cross-line'
import { extendedLineTool } from './extended-line'
import { horizontalRayTool } from './horizontal-ray'
import { INFO_LINE_DEFAULT_STATS, infoLineTool } from './info-line'
import { lineStatsLines } from './line-stats'
import { LINE_HIT_RADIUS } from './shared'
import {
  bar,
  drag,
  expectPersistence,
  handleAt,
  made,
  placeThroughLayer,
  presses,
  printed,
  renderTrace,
  rolesOf,
  strokedSegments,
} from './line-tools-test-kit'
import { rayTool } from './ray'
import { frame, pointAt } from './test-support'
import { trendAngleRadius, trendAngleTool } from './trend-angle'
import type { DrawingToolModule } from './types'

// The classic line tools. On the fixture viewport bar i sits at x = 20i + 10 and
// price p at y = 600 - p; a = bar(5, 300) is (110, 300).

const f = frame()
const R2 = LINE_HIT_RADIUS * 2

/** The two-point line tools share placement, handles and moves. */
type LineDrawing = RayDrawing | ExtendedLineDrawing | InfoLineDrawing | TrendAngleDrawing
const TWO_POINT = [
  { tool: rayTool, preset: { extendRight: true } },
  { tool: extendedLineTool, preset: { extendLeft: true, extendRight: true } },
  { tool: infoLineTool, preset: {} },
  { tool: trendAngleTool, preset: {} },
] as Array<{ tool: DrawingToolModule<LineDrawing>; preset: object }>

describe.each(TWO_POINT)('$tool.label: two-point basics', ({ tool, preset }) => {
  it('creates a zero-length line at the press, its preset on, and follows the pointer with b', () => {
    const drawing = made(tool, f, bar(5, 300))
    expect(drawing).toMatchObject({ kind: tool.kind, a: bar(5, 300), b: bar(5, 300), ...preset })
    expect(drawing.b).not.toBe(drawing.a)
    tool.updateDraft(drawing, bar(10, 350), null)
    expect(drawing.b).toEqual(bar(10, 350))
    expect(drawing.a).toEqual(bar(5, 300))
  })

  it('has size from 4px', () => {
    const drawing = made(tool, f, bar(5, 300))
    expect(tool.hasSize({ ...drawing, b: pointAt(f, 113.9, 300) }, f)).toBe(false)
    expect(tool.hasSize({ ...drawing, b: pointAt(f, 114.1, 300) }, f)).toBe(true)
  })

  it('has handles a and b at its ends, each dragging its own end', () => {
    const drawing = made(tool, f, bar(5, 300), { b: bar(10, 350) })
    const handles = tool.handles(drawing, f)
    expect(rolesOf(handles)).toEqual(['a', 'b'])
    expect(handleAt(handles, 'a')).toEqual({ x: 110, y: 300 })
    expect(handleAt(handles, 'b')).toEqual({ x: 210, y: 250 })
    const draggedA = structuredClone(drawing)
    tool.dragHandle(draggedA, drawing, 'a', bar(2, 280), bar(5, 300))
    expect(draggedA).toMatchObject({ a: bar(2, 280), b: bar(10, 350) })
    const draggedB = structuredClone(drawing)
    tool.dragHandle(draggedB, drawing, 'b', bar(12, 360), bar(10, 350))
    expect(draggedB).toMatchObject({ a: bar(5, 300), b: bar(12, 360) })
  })

  it('moves both points', () => {
    const original = made(tool, f, bar(5, 300), { b: bar(10, 350) })
    const moved = structuredClone(original)
    tool.move(moved, original, 3 * 3_600_000, -20)
    expect(moved).toMatchObject({ a: bar(8, 280), b: bar(13, 330) })
  })

  it('stores a and b, both required', () => {
    expectPersistence(tool, made(tool, f, bar(5, 300), { b: bar(10, 350) }), ['a', 'b'])
  })

  it('is placed by a drag through the layer', () => {
    const drawing = placeThroughLayer(tool.kind, drag([110, 300], [210, 250]))
    expect(drawing).toMatchObject({ a: bar(5, 300), b: bar(10, 350), ...preset })
  })
})

describe('Ray', () => {
  const ray = made(rayTool, f, bar(5, 300), { b: bar(10, 350) })

  it('draws from a on through b to the right edge', () => {
    // Slope −½ px/px: at x = 1000 it has risen 445px above a.
    expect(strokedSegments(renderTrace(rayTool, f, ray))).toEqual([[110, 300, 1000, -145]])
  })

  it('is hit on its extension but not behind a, nor 2× the radius off', () => {
    expect(rayTool.hitTest(ray, f, 160, 275)).toBe(true)
    expect(rayTool.hitTest(ray, f, 600, 55)).toBe(true)
    expect(rayTool.hitTest(ray, f, 60, 325)).toBe(false)
    expect(rayTool.hitTest(ray, f, 600, 55 + R2 * 1.2)).toBe(false)
  })

  it('takes no style patch: the extend preset is the tool', () => {
    expect(rayTool.applyStylePatch).toBeUndefined()
  })
})

describe('Extended Line', () => {
  const line = made(extendedLineTool, f, bar(5, 300), { b: bar(10, 350) })

  it('draws edge to edge through a and b', () => {
    expect(strokedSegments(renderTrace(extendedLineTool, f, line))).toEqual([[0, 355, 1000, -145]])
  })

  it('is hit either side of its points, not 2× the radius off', () => {
    expect(extendedLineTool.hitTest(line, f, 60, 325)).toBe(true)
    expect(extendedLineTool.hitTest(line, f, 600, 55)).toBe(true)
    expect(extendedLineTool.hitTest(line, f, 60, 325 + R2 * 1.2)).toBe(false)
  })
})

describe('Horizontal Ray', () => {
  const hray: HorizontalRayDrawing = made(horizontalRayTool, f, bar(5, 300))

  it('is placed whole by a press at the point', () => {
    expect(horizontalRayTool.placement).toBe('press')
    expect(hray).toMatchObject({ kind: 'horizontal-ray', a: bar(5, 300) })
    horizontalRayTool.updateDraft(hray, bar(6, 310), null)
    expect(hray.a).toEqual(bar(6, 310))
    hray.a = bar(5, 300)
    expect(horizontalRayTool.hasSize(hray, f)).toBe(true)
  })

  it('draws from a to the right edge', () => {
    expect(strokedSegments(renderTrace(horizontalRayTool, f, hray))).toEqual([[110, 300, 1000, 300]])
  })

  it('has one handle, a, which moves the whole ray; move shifts it', () => {
    const handles = horizontalRayTool.handles(hray, f)
    expect(rolesOf(handles)).toEqual(['a'])
    expect(handleAt(handles, 'a')).toEqual({ x: 110, y: 300 })
    const dragged = structuredClone(hray)
    horizontalRayTool.dragHandle(dragged, hray, 'a', bar(7, 320), bar(5, 300))
    expect(dragged.a).toEqual(bar(7, 320))
    const moved = structuredClone(hray)
    horizontalRayTool.move(moved, hray, 3_600_000, 10)
    expect(moved.a).toEqual(bar(6, 310))
  })

  it('is hit along it and just before a, not behind it nor 2× the radius off', () => {
    expect(horizontalRayTool.hitTest(hray, f, 600, 300)).toBe(true)
    expect(horizontalRayTool.hitTest(hray, f, 104, 304)).toBe(true)
    expect(horizontalRayTool.hitTest(hray, f, 110 - R2, 300)).toBe(false)
    expect(horizontalRayTool.hitTest(hray, f, 600, 300 + R2)).toBe(false)
  })

  it('stores a', () => {
    expectPersistence(horizontalRayTool, hray, ['a'])
  })

  it('is placed by a press through the layer', () => {
    expect(placeThroughLayer('horizontal-ray', presses([110, 300]))).toMatchObject({ a: bar(5, 300) })
  })
})

describe('Cross Line', () => {
  const cross: CrossLineDrawing = made(crossLineTool, f, bar(5, 300))

  it('is placed whole by a press', () => {
    expect(crossLineTool.placement).toBe('press')
    expect(cross).toMatchObject({ kind: 'cross-line', a: bar(5, 300) })
    const draft = structuredClone(cross)
    crossLineTool.updateDraft(draft, bar(6, 310), null)
    expect(draft.a).toEqual(bar(6, 310))
    expect(crossLineTool.hasSize(cross, f)).toBe(true)
  })

  it('draws a horizontal and a vertical line across the plot', () => {
    expect(strokedSegments(renderTrace(crossLineTool, f, cross))).toEqual([[0, 300, 1000, 300], [110, 0, 110, 600]])
  })

  it('has one handle at the crossing; drag and move shift the point', () => {
    const handles = crossLineTool.handles(cross, f)
    expect(rolesOf(handles)).toEqual(['a'])
    expect(handleAt(handles, 'a')).toEqual({ x: 110, y: 300 })
    const dragged = structuredClone(cross)
    crossLineTool.dragHandle(dragged, cross, 'a', bar(9, 250), bar(5, 300))
    expect(dragged.a).toEqual(bar(9, 250))
    const moved = structuredClone(cross)
    crossLineTool.move(moved, cross, -3_600_000, 5)
    expect(moved.a).toEqual(bar(4, 305))
  })

  it('is hit on either line, not 2× the radius off both', () => {
    expect(crossLineTool.hitTest(cross, f, 800, 303)).toBe(true)
    expect(crossLineTool.hitTest(cross, f, 113, 40)).toBe(true)
    expect(crossLineTool.hitTest(cross, f, 110 + R2, 300 + R2)).toBe(false)
  })

  it('stores a', () => {
    expectPersistence(crossLineTool, cross, ['a'])
  })

  it('is placed by a press through the layer', () => {
    expect(placeThroughLayer('cross-line', presses([110, 300]))).toMatchObject({ a: bar(5, 300) })
  })
})

describe('Info Line', () => {
  const rising: InfoLineDrawing = made(infoLineTool, f, bar(5, 300), { b: bar(10, 330) })

  it('draws the segment and its stats as the dialog shows them (the change, its %, bars, angle), centred, green rising and red falling', () => {
    const trace = renderTrace(infoLineTool, f, rising)
    expect(strokedSegments(trace)).toEqual([[110, 300, 210, 270]])
    // +30 on 300 is 10%, over 5 bars; on screen 100px across and 30px up: atan(0.3) = 16.7°.
    expect(printed(trace)).toEqual(lineStatsLines(f, rising.a, rising.b, 2, INFO_LINE_DEFAULT_STATS))
    expect(printed(trace).join(' ')).toMatch(/30\.00.*10\.00%.*5 bars.*16\.7°/)
    expect(trace).toContainEqual(['=', 'fillStyle', f.colors.up])
    expect(renderTrace(infoLineTool, f, { ...rising, b: bar(10, 270) })).toContainEqual(['=', 'fillStyle', f.colors.down])
    // Unset, it draws what its rows read: writing those values changes nothing.
    expect(renderTrace(infoLineTool, f, { ...rising, stats: [...INFO_LINE_DEFAULT_STATS], statsPosition: 'center', alwaysShowStats: true })).toEqual(trace)
  })

  it('is hit on the segment, not past b nor 2× the radius off', () => {
    expect(infoLineTool.hitTest(rising, f, 160, 285)).toBe(true)
    expect(infoLineTool.hitTest(rising, f, 300, 243)).toBe(false)
    expect(infoLineTool.hitTest(rising, f, 160, 285 + R2)).toBe(false)
  })
})

describe('Trend Angle', () => {
  const angle = made(trendAngleTool, f, bar(5, 300), { b: bar(10, 400) })

  it('sizes its arc under half the line, between 16 and 34px', () => {
    expect(trendAngleRadius(10)).toBe(16)
    expect(trendAngleRadius(60)).toBe(27)
    expect(trendAngleRadius(500)).toBe(34)
  })

  it('draws the line, a dashed horizontal, the arc and its angle', () => {
    const trace = renderTrace(trendAngleTool, f, angle)
    // a = (110, 300), b = (210, 200): 45° up, so the arc runs anticlockwise to −π/4.
    expect(strokedSegments(trace)).toEqual([[110, 300, 210, 200], [110, 300, 144, 300]])
    expect(trace).toContainEqual(['arc', 110, 300, 34, 0, -Math.PI / 4, true])
    expect(printed(trace)).toEqual(['45°'])
    // The label sits on the bisector (−22.5°), 48px out.
    const label = trace.find(([call]) => call === 'fillText')!
    expect(label[2]).toBeCloseTo(110 + 48 * Math.cos(Math.PI / 8))
    expect(label[3]).toBeCloseTo(300 - 48 * Math.sin(Math.PI / 8) + 0.5)
  })

  it('measures leftward lines from the left-pointing horizontal', () => {
    const left = { ...angle, b: bar(0, 350) }
    // (110, 300) → (10, 250): up and to the left, 153° from the right-pointing horizontal.
    const trace = renderTrace(trendAngleTool, f, left)
    expect(printed(trace)).toEqual(['153°'])
    expect(strokedSegments(trace)[1]).toEqual([110, 300, 76, 300])
    const arc = trace.find(([call]) => call === 'arc')!
    expect(arc[4]).toBe(Math.PI)
    expect(arc[6]).toBe(false)
  })

  it('is hit on the line, not 2× the radius off', () => {
    expect(trendAngleTool.hitTest(angle, f, 160, 250)).toBe(true)
    expect(trendAngleTool.hitTest(angle, f, 160, 250 + R2)).toBe(false)
  })
})
