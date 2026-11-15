import { describe, expect, it } from 'vitest'
import type { PitchforkDrawing } from '../types'
import { insidePitchforkTool } from './inside-pitchfork'
import {
  bar,
  drag,
  expectPersistence,
  fills,
  handleAt,
  made,
  placeThroughLayer,
  presses,
  renderTrace,
  rolesOf,
  strokedSegments,
} from './line-tools-test-kit'
import { modifiedSchiffPitchforkTool } from './modified-schiff-pitchfork'
import { andrewsPitchforkTool } from './pitchfork'
import { forkFor } from './pitchfork-shared'
import { schiffPitchforkTool } from './schiff-pitchfork'
import { LINE_HIT_RADIUS } from './shared'
import { frame, HOUR, pointAt, recordingContext, type Trace } from './test-support'
import type { DraftContext } from './types'

// The four pitchforks. Bar i sits at x = 20i + 10 and price p at y = 600 - p,
// so a = bar(5, 300) is (110, 300), b = bar(10, 400) is (210, 200) and
// c = bar(10, 200) is (210, 400); the middle of b–c is (210, 300).

const f = frame()
const R2 = LINE_HIT_RADIUS * 2
const A = { x: 110, y: 300 }
const B = { x: 210, y: 200 }
const C = { x: 210, y: 400 }

describe('pitchfork medians and tines', () => {
  it('Andrews: from a to the middle of b–c, tines through b and c', () => {
    expect(forkFor('pitchfork', A, B, C)).toEqual({ origin: A, target: { x: 210, y: 300 }, upper: B, lower: C })
  })

  it('Schiff: the median starts halfway along a–b', () => {
    expect(forkFor('schiff-pitchfork', A, B, C)).toEqual({ origin: { x: 160, y: 250 }, target: { x: 210, y: 300 }, upper: B, lower: C })
  })

  it('modified Schiff: the median starts halfway from a to the middle of b–c', () => {
    expect(forkFor('modified-schiff-pitchfork', A, B, C)).toEqual({ origin: { x: 160, y: 300 }, target: { x: 210, y: 300 }, upper: B, lower: C })
  })

  it('inside: from a, tines a quarter and three quarters along b–c', () => {
    expect(forkFor('inside-pitchfork', A, B, C)).toEqual({
      origin: A, target: { x: 210, y: 300 }, upper: { x: 210, y: 250 }, lower: { x: 210, y: 350 },
    })
  })
})

const VARIANTS = [
  { tool: andrewsPitchforkTool, kind: 'pitchfork', median: [110, 300, 1000, 300], tines: [[210, 200, 1000, 200], [210, 400, 1000, 400]] },
  // Heading (50, 50) from (160, 250), down-right: each leaves by the bottom edge, y = 600.
  { tool: schiffPitchforkTool, kind: 'schiff-pitchfork', median: [160, 250, 510, 600], tines: [[210, 200, 610, 600], [210, 400, 410, 600]] },
  { tool: modifiedSchiffPitchforkTool, kind: 'modified-schiff-pitchfork', median: [160, 300, 1000, 300], tines: [[210, 200, 1000, 200], [210, 400, 1000, 400]] },
  { tool: insidePitchforkTool, kind: 'inside-pitchfork', median: [110, 300, 1000, 300], tines: [[210, 250, 1000, 250], [210, 350, 1000, 350]] },
] as const

describe.each(VARIANTS)('$tool.label', ({ tool, kind, median, tines }) => {
  const fork: PitchforkDrawing = made(tool, f, bar(5, 300), { b: bar(10, 400), c: bar(10, 200) })
  const context: DraftContext = { frame: f, hasSize: (drawing) => tool.hasSize(drawing as PitchforkDrawing, f) }

  it('creates its three points at the press; b, then c, follow the pointer', () => {
    const drawing = made(tool, f, bar(5, 300))
    expect(drawing).toMatchObject({ kind, a: bar(5, 300), b: bar(5, 300), c: bar(5, 300) })
    tool.updateDraft(drawing, bar(10, 400), 'handle')
    expect(drawing).toMatchObject({ b: bar(10, 400), c: bar(10, 400) })
    tool.updateDraft(drawing, bar(10, 200), 'tines')
    expect(drawing).toMatchObject({ a: bar(5, 300), b: bar(10, 400), c: bar(10, 200) })
  })

  it('places the handle, then commits once b–c has length', () => {
    const draft = tool.draft!
    expect(draft.initialStage).toBe('handle')
    expect(draft.press(made(tool, f, bar(5, 300)), 'handle', context)).toEqual({ stage: 'handle', commit: false })
    expect(draft.press(fork, 'handle', context)).toEqual({ stage: 'tines', commit: false })
    expect(draft.release(fork, 'handle', true, context)).toBe('tines')
    expect(draft.release(fork, 'handle', false, context)).toBe('handle')
    expect(draft.press(fork, 'tines', context)).toEqual({ stage: 'tines', commit: true })
    expect(draft.press({ ...fork, c: fork.b }, 'tines', context).commit).toBe(false)
  })

  it('draws only the handle until c is placed', () => {
    const trace: Trace = []
    expect(tool.renderDraft!(recordingContext(trace), f, fork, 'handle')).toBe(true)
    expect(strokedSegments(trace)).toEqual([[110, 300, 210, 200]])
    expect(tool.renderDraft!(recordingContext([]), f, fork, 'tines')).toBe(false)
  })

  it('has size from 4px of handle', () => {
    expect(tool.hasSize({ ...fork, b: pointAt(f, 113.9, 300) }, f)).toBe(false)
    expect(tool.hasSize({ ...fork, b: pointAt(f, 114.1, 300) }, f)).toBe(true)
  })

  it('draws the dashed base, the band, both tines and the median to the plot edge', () => {
    const trace = renderTrace(tool, f, fork)
    expect(fills(trace)).toBe(1)
    expect(trace).toContainEqual(['setLineDash', [4, 4]])
    // A median that starts off a (the Schiff forks) is tied to a, dashed too.
    const tie = median[0] === 110 && median[1] === 300 ? [] : [[110, 300, median[0], median[1]]]
    expect(strokedSegments(trace)).toEqual([[210, 200, 210, 400], ...tie, ...tines, median])
  })

  it('has handles a, b and c, each dragging its point', () => {
    const handles = tool.handles(fork, f)
    expect(rolesOf(handles)).toEqual(['a', 'b', 'c'])
    expect([handleAt(handles, 'a'), handleAt(handles, 'b'), handleAt(handles, 'c')]).toEqual([A, B, C])
    for (const role of ['a', 'b', 'c'] as const) {
      const dragged = structuredClone(fork)
      tool.dragHandle(dragged, fork, role, bar(20, 100), bar(0, 0))
      expect(dragged).toEqual({ ...fork, [role]: bar(20, 100) })
    }
  })

  it('moves all three points', () => {
    const moved = structuredClone(fork)
    tool.move(moved, fork, HOUR, -10)
    expect(moved).toMatchObject({ a: bar(6, 290), b: bar(11, 390), c: bar(11, 190) })
  })

  it('is hit on the median, a tine or the base, not 2× the radius off them', () => {
    const [mx1, my1, mx2, my2] = median
    const onMedian = { x: mx1 + (mx2 - mx1) * 0.05, y: my1 + (my2 - my1) * 0.05 }
    expect(tool.hitTest(fork, f, onMedian.x, onMedian.y)).toBe(true)
    expect(tool.hitTest(fork, f, (tines[0][0] + tines[0][2]) / 2, (tines[0][1] + tines[0][3]) / 2)).toBe(true)
    expect(tool.hitTest(fork, f, 210, 220)).toBe(true)
    // Below the lower tine, clear of it by 2× the radius.
    const [lx1, ly1, lx2, ly2] = tines[1]
    expect(tool.hitTest(fork, f, (lx1 + lx2) / 2, (ly1 + ly2) / 2 + R2 * 1.5)).toBe(false)
    expect(tool.hitTest(fork, f, (lx1 + lx2) / 2, (ly1 + ly2) / 2 + 2)).toBe(true)
    // Behind the median's origin.
    expect(tool.hitTest(fork, f, 20, 300 + R2 * 4)).toBe(false)
  })

  it('stores three points', () => {
    expectPersistence(tool, fork, ['a', 'b', 'c'])
  })

  it('is placed through the layer: a drag for the handle, then a press for c', () => {
    const drawing = placeThroughLayer(kind, [...drag([110, 300], [210, 200]), ...presses([210, 400])])
    expect(drawing).toMatchObject({ kind, a: bar(5, 300), b: bar(10, 400), c: bar(10, 200) })
  })
})
