import { describe, expect, it } from 'vitest'
import type { ChartPatternDrawing, DrawingPoint } from '../types'
import { abcdPatternTool } from './abcd-pattern'
import { cypherPatternTool } from './cypher-pattern'
import { headAndShouldersTool, necklineSegment } from './head-and-shoulders'
import {
  legRatio,
  PATTERN_POINT_COUNT,
  screenPoints,
  vertexLabelAt,
  type ChartPatternKind,
} from './patterns-shared'
import { click, expectPersistence, expectPlacedAndStored, placeThroughLayer, renderCalls, rounded, textsOf, callsOf } from './port-test-support'
import { frame, HOUR, newBase, pointAt } from './test-support'
import { threeDrivesTool } from './three-drives'
import { triangleLines, trianglePatternTool } from './triangle-pattern'
import type { DraftContext, DrawingToolModule, HandleRole } from './types'
import { xabcdPatternTool } from './xabcd-pattern'

const f = frame()
const at = (x: number, y: number): DrawingPoint => pointAt(f, x, y)
const create = { intervalMs: HOUR, frame: f, x: 0 }
const sized: DraftContext = { frame: f, hasSize: () => true }
const unsized: DraftContext = { frame: f, hasSize: () => false }

type PatternTool = DrawingToolModule<ChartPatternDrawing>

interface Case {
  tool: PatternTool
  /** Canvas points, one per pattern point. */
  points: [number, number][]
  /** What its render prints: vertex labels, then ratios. */
  texts: string[]
  /** The two points of a drawn line to hit-test (default: the first leg). */
  line?: [number, number]
}

// Prices are 600 - y, so each leg's size reads straight off the y values.
const CASES: Case[] = [
  {
    // AB 200, BC 100 (0.5 of AB), CD 200 (= AB).
    tool: abcdPatternTool as unknown as PatternTool,
    points: [[110, 400], [210, 200], [310, 300], [410, 100]],
    texts: ['A', 'B', 'C', 'D', '0.500', '1.000'],
  },
  {
    // XA 300, AB 150 (0.5 XA), BC 100 (0.667 AB), CD 200 (2 BC).
    tool: xabcdPatternTool as unknown as PatternTool,
    points: [[110, 500], [210, 200], [310, 350], [410, 250], [510, 450]],
    texts: ['X', 'A', 'B', 'C', 'D', '0.500', '0.667', '2.000'],
  },
  {
    // Same points: AB/XA 0.5, XC/XA 250/300, CD/XC 200/250.
    tool: cypherPatternTool as unknown as PatternTool,
    points: [[110, 500], [210, 200], [310, 350], [410, 250], [510, 450]],
    texts: ['X', 'A', 'B', 'C', 'D', '0.500', '0.833', '0.800'],
  },
  {
    tool: headAndShouldersTool as unknown as PatternTool,
    points: [[110, 420], [210, 250], [310, 350], [410, 150], [510, 330], [610, 260], [710, 420]],
    texts: ['LS', 'H', 'RS'],
  },
  {
    // Drive 1 200, A 80 (0.4), drive 2 180 (2.25 of A), B 80 (0.444), drive 3 180.
    tool: threeDrivesTool as unknown as PatternTool,
    points: [[110, 500], [190, 300], [270, 380], [350, 200], [430, 280], [510, 100], [590, 200]],
    texts: ['1', 'A', '2', 'B', '3', '0.400', '2.250', '0.444', '2.250'],
  },
  {
    tool: trianglePatternTool as unknown as PatternTool,
    points: [[110, 100], [110, 500], [510, 200], [510, 400]],
    texts: ['A', 'B', 'C', 'D'],
    line: [0, 2],
  },
]

function placed(entry: Case): ChartPatternDrawing {
  return { ...entry.tool.create(newBase(), at(...entry.points[0]), create), points: entry.points.map(([x, y]) => at(x, y)) }
}

for (const entry of CASES) {
  const { tool } = entry
  const count = PATTERN_POINT_COUNT[tool.kind as ChartPatternKind]

  describe(tool.kind, () => {
    it(`takes ${count} points`, () => {
      expect(entry.points).toHaveLength(count)
    })

    it('drafts one point per press, the last one following the pointer, and commits on the last', () => {
      const drawing = tool.create(newBase(), at(...entry.points[0]), create)
      expect(drawing).toMatchObject({ kind: tool.kind, points: [at(...entry.points[0]), at(...entry.points[0])] })
      expect(tool.draft!.initialStage).toBeNull()
      for (let index = 1; index < count; index += 1) {
        tool.updateDraft(drawing, at(...entry.points[index]), null)
        expect(drawing.points[index]).toEqual(at(...entry.points[index]))
        expect(tool.draft!.press(drawing, null, unsized)).toEqual({ stage: null, commit: false })
        expect(drawing.points).toHaveLength(index + 1)
        const step = tool.draft!.press(drawing, null, sized)
        expect(step.commit).toBe(index === count - 1)
        expect(drawing.points).toHaveLength(Math.min(index + 2, count))
        expect(tool.draft!.release(drawing, null, true, sized)).toBeNull()
      }
    })

    it('has a size once the leg being placed is 4px long', () => {
      const drawing = tool.create(newBase(), at(300, 300), create)
      expect(tool.hasSize({ ...drawing, points: [at(300, 300), at(303.9, 300)] }, f)).toBe(false)
      expect(tool.hasSize({ ...drawing, points: [at(300, 300), at(304.1, 300)] }, f)).toBe(true)
      // Earlier legs don't count.
      expect(tool.hasSize({ ...drawing, points: [at(0, 0), at(300, 300), at(302, 300)] }, f)).toBe(false)
    })

    it('has a point-n handle per point, each dragging its own point', () => {
      const drawing = placed(entry)
      const handles = tool.handles(drawing, f)
      expect(handles.map((handle) => handle.role)).toEqual(entry.points.map((_, index) => `point-${index}`))
      expect(rounded(handles.map(({ x, y }) => [x, y]))).toEqual(entry.points)
      for (let index = 0; index < count; index += 1) {
        const next = placed(entry)
        tool.dragHandle(next, placed(entry), `point-${index}` as HandleRole, at(5, 5), at(0, 0))
        expect(next.points.map((point, i) => (i === index ? point : null)).filter(Boolean)).toEqual([at(5, 5)])
        expect(next.points.filter((_, i) => i !== index)).toEqual(placed(entry).points.filter((_, i) => i !== index))
      }
    })

    it('move translates every point', () => {
      const drawing = placed(entry)
      tool.move(drawing, placed(entry), 2 * HOUR, -7)
      expect(drawing.points).toEqual(placed(entry).points.map((point) => ({ time: point.time + 2 * HOUR, price: point.price - 7 })))
    })

    it('hit-tests one of its lines, not 16px off it', () => {
      const [from, to] = entry.line ?? [0, 1]
      const [[x1, y1], [x2, y2]] = [entry.points[from], entry.points[to]]
      const length = Math.hypot(x2 - x1, y2 - y1)
      const normal = { x: -(y2 - y1) / length, y: (x2 - x1) / length }
      const mid = { x: (x1 + x2) / 2, y: (y1 + y2) / 2 }
      expect(tool.hitTest(placed(entry), f, mid.x, mid.y)).toBe(true)
      expect(tool.hitTest(placed(entry), f, mid.x + normal.x * 16, mid.y + normal.y * 16)).toBe(false)
    })

    it('persists only with all its points', () => {
      const drawing = placed(entry)
      expectPersistence(tool, drawing, { points: drawing.points.slice(0, -1) })
      expect(tool.isPersisted({ ...drawing, points: [...drawing.points.slice(1), { time: 'x', price: 1 }] })).toBe(false)
      expect(tool.isPersisted({ ...drawing, points: 'none' })).toBe(false)
    })

    it('renders its labels and ratios', () => {
      expect(textsOf(renderCalls(tool, f, placed(entry)))).toEqual(entry.texts)
    })

    it('renders a partial draft without throwing', () => {
      const drawing = { ...placed(entry), points: placed(entry).points.slice(0, 2) }
      expect(() => renderCalls(tool, f, drawing)).not.toThrow()
    })

    it('places through the layer, one click per point', () => {
      const { layer, drawing } = placeThroughLayer(tool.kind, entry.points.flatMap(([x, y]) => click(x, y)))
      const pattern = expectPlacedAndStored(layer, drawing, tool.kind) as ChartPatternDrawing
      expect(rounded(screenPoints(f, pattern.points))).toEqual(entry.points.map(([x, y]) => ({ x, y })))
    })
  })
}

describe('pattern maths', () => {
  it('leg ratios divide price moves, and are null past the placed points or over a flat leg', () => {
    const points = [at(0, 500), at(0, 200), at(0, 350)]
    expect(legRatio(points, [1, 2], [0, 1])).toBe(0.5)
    expect(legRatio(points, [2, 3], [1, 2])).toBeNull()
    expect(legRatio([at(0, 1), at(0, 1), at(0, 5)], [1, 2], [0, 1])).toBeNull()
  })

  it('vertex labels sit 16px outward from the pattern\'s centre', () => {
    const pts = [{ x: 0, y: 0 }, { x: 100, y: 0 }]
    expect(vertexLabelAt(pts, 0)).toEqual({ x: -16, y: 0 })
    expect(vertexLabelAt(pts, 1)).toEqual({ x: 116, y: 0 })
    expect(vertexLabelAt([{ x: 5, y: 5 }], 0)).toEqual({ x: 5, y: -11 })
  })

  it('XABCD shades the X-A-B and B-C-D triangles', () => {
    const trace = renderCalls(xabcdPatternTool as unknown as PatternTool, f, placed(CASES[1]))
    const fills = trace.filter((call) => call[0] === 'fill')
    // Two triangles, then one pill per label and ratio.
    expect(fills).toHaveLength(2 + 8)
  })

  it('head and shoulders: the neckline runs through both troughs to the plot edges', () => {
    const pts = screenPoints(f, placed(CASES[3]).points)
    // Troughs (310, 350) and (510, 330): slope -0.1.
    expect(rounded(necklineSegment(pts, f))).toEqual([{ x: 0, y: 381 }, { x: 1000, y: 281 }])
    expect(necklineSegment(pts.slice(0, 4), f)).toBeNull()
    // Peaks label above; an inverse pattern labels below.
    const tags = (points: [number, number][]) => callsOf(renderCalls(headAndShouldersTool as unknown as PatternTool, f, placed({ ...CASES[3], points })), 'fillText')
      .map((call) => rounded(call.slice(1), 1))
    expect(tags(CASES[3].points)).toEqual([[210, 234.5], [410, 134.5], [610, 244.5]])
    const inverse = CASES[3].points.map(([x, y]): [number, number] => [x, 600 - y])
    expect(tags(inverse)).toEqual([[210, 366.5], [410, 466.5], [610, 356.5]])
    // The neckline picks the pattern too, far from the polyline.
    expect(headAndShouldersTool.hitTest(placed(CASES[3]) as never, f, 900, 291)).toBe(true)
  })

  it('triangle: converging lines run to their apex; diverging ones stop at their points', () => {
    const pts = screenPoints(f, placed(CASES[5]).points)
    expect(rounded(triangleLines(pts))).toEqual([
      [{ x: 110, y: 100 }, { x: 910, y: 300 }],
      [{ x: 110, y: 500 }, { x: 910, y: 300 }],
    ])
    const diverging = [{ x: 110, y: 200 }, { x: 110, y: 400 }, { x: 510, y: 50 }, { x: 510, y: 550 }]
    expect(triangleLines(diverging)).toEqual([[diverging[0], diverging[2]], [diverging[1], diverging[3]]])
    expect(triangleLines(pts.slice(0, 2))).toEqual([[pts[0], pts[1]]])
  })
})
