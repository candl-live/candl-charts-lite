import { describe, expect, it } from 'vitest'
import { applyDrawingTemplate, defaultTemplatePayload, extractDrawingSettings } from '../../templates/drawing-template'
import type {
  DrawingPoint,
  FibonacciChannelDrawing,
  FibonacciCircleDrawing,
  FibonacciSpeedFanDrawing,
  FibonacciTimeExtensionDrawing,
  FibonacciWedgeDrawing,
} from '../types'
import { fibonacciChannelLines, fibonacciChannelTool } from './fibonacci-channel'
import { fibonacciCircleTool, fibonacciRings } from './fibonacci-circle'
import { formatFibRatio, hasFibonacciLevels } from './fibonacci-shared'
import { fibonacciSpeedFanTool, speedFanRays } from './fibonacci-speed-fan'
import { fibonacciTimeExtensionTool, timeExtensionTimes } from './fibonacci-time-extension'
import { fibonacciWedgeTool } from './fibonacci-wedge'
import {
  callsOf,
  click,
  drag,
  expectPersistence,
  expectPlacedAndStored,
  placeThroughLayer,
  renderCalls,
  rounded,
  textsOf,
} from './port-test-support'
import { frame, HOUR, newBase, pointAt, recordingContext } from './test-support'
import type { DraftContext } from './types'

const f = frame()
const at = (x: number, y: number): DrawingPoint => pointAt(f, x, y)
const create = { intervalMs: HOUR, frame: f, x: 0 }
const draftContext: DraftContext = { frame: f, hasSize: () => true }
const LEVEL_FIELDS = { fillColor: 1, fillOpacity: '0.1', levels: [{ id: 'x' }], multicolor: 'yes' }
const OPTIONAL_LEVEL_FIELDS = ['levels', 'multicolor']

/** Screen position of a stored point. */
const xy = (point: DrawingPoint) => rounded({ x: f.timeToX(point.time), y: f.priceToY(point.price) })

function twoPoint<D extends { a: DrawingPoint; b: DrawingPoint }>(drawing: D, a: [number, number], b: [number, number]): D {
  return { ...drawing, a: at(...a), b: at(...b) }
}

describe('Fibonacci tools share the level table', () => {
  it('every new kind owns editable levels', () => {
    for (const tool of [fibonacciSpeedFanTool, fibonacciChannelTool, fibonacciCircleTool, fibonacciTimeExtensionTool, fibonacciWedgeTool]) {
      const drawing = tool.create(newBase(), at(300, 300), create)
      expect(hasFibonacciLevels(drawing), tool.kind).toBe(true)
      expect(drawing.multicolor).toBe(true)
      expect(drawing.levels?.length).toBeGreaterThan(0)
    }
    expect(formatFibRatio(61.8)).toBe('0.618')
    expect(formatFibRatio(100)).toBe('1')
  })

  it('templates: their settings rows (the channel carries extend, the circle does not), and they apply back', () => {
    expect(defaultTemplatePayload('fibonacci-channel')).toMatchObject({ family: 'tool', drawingKind: 'fibonacci-channel', settings: { extend: 'none' } })
    expect(defaultTemplatePayload('fibonacci-circle')?.settings).not.toHaveProperty('extend')
    const channel = { ...fibonacciChannelTool.create(newBase(), at(100, 300), create), extendRight: true }
    const payload = extractDrawingSettings(channel)!
    expect(payload).toMatchObject({ family: 'tool', drawingKind: 'fibonacci-channel', settings: { extend: 'right' } })
    const restyled = applyDrawingTemplate({ ...channel, extendRight: false, lineColor: '#000' }, payload)
    expect(restyled).toMatchObject({ extendRight: true, lineColor: channel.lineColor })
    expect(applyDrawingTemplate(fibonacciCircleTool.create(newBase(), at(1, 1), create), payload)).toBeNull()
  })

  it('templates saved before these tools had settings rows still apply', () => {
    const channel = fibonacciChannelTool.create(newBase(), at(100, 300), create)
    const levels = channel.levels!.map((level) => ({ ...level, color: '#123456' }))
    const old = {
      family: 'fibonacci' as const,
      drawingKind: 'fibonacci-channel' as const,
      settings: {
        lineColor: '#000000', lineOpacity: 1, lineWidth: 3, lineStyle: 'dashed' as const,
        levels, multicolor: false, fillsHidden: true, linesHidden: false, extendLeft: true, extendRight: false,
      },
    }
    const restyled = applyDrawingTemplate(channel, old)!
    expect(restyled).toMatchObject({ lineColor: '#000000', lineWidth: 3, multicolor: false, fillsHidden: true, extendLeft: true })
    expect(restyled.levels?.every((level) => level.color === '#123456')).toBe(true)
  })
})

describe('fibonacci-speed-fan', () => {
  const tool = fibonacciSpeedFanTool
  const placed = (): FibonacciSpeedFanDrawing => twoPoint(tool.create(newBase(), at(110, 400), create), [110, 400], [310, 200])

  it('creates a drafting fan whose b follows the pointer', () => {
    const drawing = tool.create(newBase(), at(110, 400), create)
    expect(drawing).toMatchObject({ kind: 'fibonacci-speed-fan', a: at(110, 400), b: at(110, 400) })
    expect(drawing.levels?.map((level) => level.value)).toEqual([23.6, 38.2, 50, 61.8, 78.6, 100])
    tool.updateDraft(drawing, at(310, 200), null)
    expect(drawing.b).toEqual(at(310, 200))
  })

  it('has a size from 4px', () => {
    const drawing = tool.create(newBase(), at(300, 300), create)
    expect(tool.hasSize({ ...drawing, b: at(303.9, 300) }, f)).toBe(false)
    expect(tool.hasSize({ ...drawing, b: at(304.1, 300) }, f)).toBe(true)
  })

  it('rays run from a through each level on b\'s vertical to the plot edge', () => {
    const rays = rounded(speedFanRays(placed(), f))
    expect(rays.map((ray) => ray.ratio)).toEqual([0.236, 0.382, 0.5, 0.618, 0.786, 1])
    // 50%: halfway down b's vertical (y 400 → 200), slope -0.5 px/px, so y -45 at x 1000.
    expect(rays[2].target).toEqual({ x: 310, y: 300 })
    expect(rays[2].end).toEqual({ x: 1000, y: -45 })
    expect(rays[5].end).toEqual({ x: 1000, y: 400 - 890 })
    // b left of a: the rays go to the left edge.
    const left = rounded(speedFanRays(twoPoint(placed(), [510, 400], [310, 300]), f))
    expect(left[5].end).toEqual({ x: 0, y: 400 - 510 * 0.5 })
  })

  it('handles a and b drag their points; move translates both', () => {
    const drawing = placed()
    expect(tool.handles(drawing, f).map((handle) => handle.role)).toEqual(['a', 'b'])
    tool.dragHandle(drawing, placed(), 'a', at(50, 50), at(0, 0))
    tool.dragHandle(drawing, placed(), 'b', at(60, 60), at(0, 0))
    expect([drawing.a, drawing.b]).toEqual([at(50, 50), at(60, 60)])
    tool.move(drawing, placed(), HOUR, 10)
    expect([drawing.a, drawing.b]).toEqual([placed().a, placed().b].map((p) => ({ time: p.time + HOUR, price: p.price + 10 })))
  })

  it('hit-tests its rays, not 16px off them', () => {
    expect(tool.hitTest(placed(), f, 600, 155)).toBe(true) // the 50% ray at x 600: 400 - 0.5·490
    expect(tool.hitTest(placed(), f, 600, 155 + 16)).toBe(false)
  })

  it('persists, patches and renders its rays and ratios', () => {
    expectPersistence(tool, placed(), { a: { time: 'x' }, b: null, ...LEVEL_FIELDS }, OPTIONAL_LEVEL_FIELDS)
    const drawing = placed()
    tool.applyStylePatch!(drawing, { fillOpacity: 3, fillColor: '#fff', lineColor: '#000', fillsHidden: true })
    expect(drawing).toMatchObject({ fillOpacity: 1, fillColor: '#fff', multicolor: false, fillsHidden: true })
    const trace = renderCalls(tool, f, placed())
    expect(textsOf(trace)).toEqual(['0.236', '0.382', '0.5', '0.618', '0.786', '1'])
    expect(rounded(callsOf(trace, 'lineTo'))).toContainEqual([1000, -45])
    expect(callsOf(trace, 'fill')).toHaveLength(5)
  })

  it('places through the layer with a drag', () => {
    const { layer, drawing } = placeThroughLayer('fibonacci-speed-fan', drag(110, 400, 310, 200))
    const fan = expectPlacedAndStored(layer, drawing, 'fibonacci-speed-fan') as FibonacciSpeedFanDrawing
    expect([xy(fan.a), xy(fan.b)]).toEqual([{ x: 110, y: 400 }, { x: 310, y: 200 }])
  })
})

describe('fibonacci-channel', () => {
  const tool = fibonacciChannelTool
  const placed = (): FibonacciChannelDrawing => ({ ...twoPoint(tool.create(newBase(), at(110, 400), create), [110, 400], [310, 300]), offsetPrice: -100 })

  it('drafts the baseline, then the width', () => {
    const drawing = tool.create(newBase(), at(110, 400), create)
    expect(drawing).toMatchObject({ kind: 'fibonacci-channel', offsetPrice: 0 })
    expect(tool.draft!.initialStage).toBe('baseline')
    tool.updateDraft(drawing, at(310, 300), 'baseline')
    expect(drawing.b).toEqual(at(310, 300))
    expect(tool.draft!.release(drawing, 'baseline', true, draftContext)).toBe('width')
    // At x 210 the baseline is at y 350 (price 250); the pointer is 100 below it.
    tool.updateDraft(drawing, at(210, 450), 'width')
    expect(drawing.offsetPrice).toBeCloseTo(-100, 6)
    expect(tool.draft!.press(drawing, 'width', draftContext)).toEqual({ stage: 'width', commit: true })
    expect(tool.draft!.press({ ...drawing, offsetPrice: 3 }, 'width', draftContext).commit).toBe(false)
  })

  it('has a size from 4px', () => {
    const drawing = placed()
    expect(tool.hasSize({ ...drawing, b: at(113.9, 400) }, f)).toBe(false)
    expect(tool.hasSize({ ...drawing, b: at(114.1, 400) }, f)).toBe(true)
  })

  it('levels sit at their fraction of the width, labelled with their price at b', () => {
    const lines = rounded(fibonacciChannelLines(placed(), f))
    const half = lines.find((line) => line.level.value === 50)!
    expect(half).toMatchObject({ x1: 110, y1: 450, x2: 310, y2: 350, price: 250 })
    expect(lines.map((line) => line.price)).toEqual([300, 276.4, 261.8, 250, 238.2, 221.4, 200])
    // Extended right, the lines run on along their slope.
    const extended = rounded(fibonacciChannelLines({ ...placed(), extendRight: true }, f))
    expect(extended[0]).toMatchObject({ x2: 1000, y2: 400 - 0.5 * 890 })
  })

  it('handles: a, b and the width on the 100% line', () => {
    const drawing = placed()
    expect(rounded(tool.handles(drawing, f))).toEqual([
      { x: 110, y: 400, role: 'a' }, { x: 310, y: 300, role: 'b' }, { x: 210, y: 450, role: 'c' },
    ])
    tool.dragHandle(drawing, placed(), 'c', at(210, 500), at(210, 450))
    expect(drawing.offsetPrice).toBeCloseTo(-150, 6)
    tool.dragHandle(drawing, placed(), 'a', at(100, 100), at(0, 0))
    tool.dragHandle(drawing, placed(), 'b', at(200, 100), at(0, 0))
    expect([drawing.a, drawing.b]).toEqual([at(100, 100), at(200, 100)])
    tool.move(drawing, placed(), HOUR, 5)
    expect(drawing.a).toEqual({ time: placed().a.time + HOUR, price: placed().a.price + 5 })
    expect(drawing.b).toEqual({ time: placed().b.time + HOUR, price: placed().b.price + 5 })
  })

  it('hit-tests its lines and body, not 16px past the edge', () => {
    expect(tool.hitTest(placed(), f, 210, 400)).toBe(true) // inside
    expect(tool.hitTest(placed(), f, 210, 450)).toBe(true) // on 100%
    expect(tool.hitTest(placed(), f, 210, 466)).toBe(false)
  })

  it('persists, patches and renders lines labelled with ratio and price', () => {
    expectPersistence(tool, placed(), { a: 1, b: null, offsetPrice: 'x', ...LEVEL_FIELDS }, OPTIONAL_LEVEL_FIELDS)
    const drawing = placed()
    tool.applyStylePatch!(drawing, { extendLeft: true, linesHidden: true })
    expect(drawing).toMatchObject({ extendLeft: true, linesHidden: true })
    const trace = renderCalls(tool, f, placed())
    expect(textsOf(trace)).toContain('0.5  250.00')
    expect(textsOf(trace)).toHaveLength(7)
    expect(callsOf(trace, 'fill')).toHaveLength(6)
    expect(textsOf(renderCalls(tool, f, drawing))).toEqual([])
  })

  it('places through the layer: baseline drag, then a press for the width', () => {
    const { layer, drawing } = placeThroughLayer('fibonacci-channel', [...drag(110, 400, 310, 300), ['move', 210, 450], ...click(210, 450)])
    const channel = expectPlacedAndStored(layer, drawing, 'fibonacci-channel') as FibonacciChannelDrawing
    expect(channel.offsetPrice).toBeCloseTo(-100, 6)
  })
})

describe('fibonacci-circle', () => {
  const tool = fibonacciCircleTool
  const placed = (): FibonacciCircleDrawing => twoPoint(tool.create(newBase(), at(300, 300), create), [300, 300], [360, 380])

  it('creates a circle whose b follows the pointer', () => {
    const drawing = tool.create(newBase(), at(300, 300), create)
    expect(drawing).toMatchObject({ kind: 'fibonacci-circle', a: at(300, 300), b: at(300, 300) })
    tool.updateDraft(drawing, at(360, 380), null)
    expect(drawing.b).toEqual(at(360, 380))
    expect(tool.hasSize({ ...drawing, b: at(303.9, 300) }, f)).toBe(false)
    expect(tool.hasSize({ ...drawing, b: at(304.1, 300) }, f)).toBe(true)
  })

  it('rings: the radius a→b on screen times each level, 0% skipped', () => {
    const { cx, cy, radius, rings } = rounded(fibonacciRings(placed(), f))
    expect({ cx, cy, radius }).toEqual({ cx: 300, cy: 300, radius: 100 })
    expect(rings.map((ring) => ring.r)).toEqual([23.6, 38.2, 50, 61.8, 78.6, 100])
  })

  it('handles, drags and moves', () => {
    const drawing = placed()
    expect(tool.handles(drawing, f).map((handle) => handle.role)).toEqual(['a', 'b'])
    tool.dragHandle(drawing, placed(), 'b', at(400, 300), at(0, 0))
    expect(rounded(fibonacciRings(drawing, f)).radius).toBe(100)
    tool.dragHandle(drawing, placed(), 'a', at(380, 300), at(0, 0))
    expect(rounded(fibonacciRings(drawing, f)).radius).toBe(20)
    tool.move(drawing, placed(), -HOUR, 1)
    expect(drawing.a).toEqual({ time: placed().a.time - HOUR, price: placed().a.price + 1 })
  })

  it('hit-tests on a ring, not 16px outside the outer one', () => {
    expect(tool.hitTest(placed(), f, 400, 300)).toBe(true)
    expect(tool.hitTest(placed(), f, 300, 150)).toBe(false)
    expect(tool.hitTest(placed(), f, 416, 300)).toBe(false)
  })

  it('persists and renders rings with their ratios', () => {
    expectPersistence(tool, placed(), { a: 'x', b: { price: 1 }, ...LEVEL_FIELDS }, OPTIONAL_LEVEL_FIELDS)
    const trace = renderCalls(tool, f, placed())
    // 5 bands (two arcs each), then the 6 rings.
    const arcs = rounded(callsOf(trace, 'arc'))
    expect(arcs).toHaveLength(16)
    expect(arcs.slice(-6).map((call) => call[2])).toEqual([23.6, 38.2, 50, 61.8, 78.6, 100])
    expect(textsOf(trace)).toEqual(['0.236', '0.382', '0.5', '0.618', '0.786', '1'])
    // The ring label sits just above the ring's top.
    expect(rounded(callsOf(trace, 'fillText').at(-1))).toEqual(['1', 300, 198])
  })

  it('places through the layer with a drag', () => {
    const { layer, drawing } = placeThroughLayer('fibonacci-circle', drag(300, 300, 360, 380))
    expectPlacedAndStored(layer, drawing, 'fibonacci-circle')
  })
})

describe('fibonacci-wedge', () => {
  const tool = fibonacciWedgeTool
  const placed = (): FibonacciWedgeDrawing => twoPoint(tool.create(newBase(), at(300, 300), create), [300, 300], [400, 300])

  it('creates a wedge whose b follows the pointer', () => {
    const drawing = tool.create(newBase(), at(300, 300), create)
    expect(drawing.kind).toBe('fibonacci-wedge')
    expect(drawing.levels?.map((level) => level.value)).toEqual([23.6, 38.2, 50, 61.8, 78.6, 100])
    tool.updateDraft(drawing, at(400, 300), null)
    expect(drawing.b).toEqual(at(400, 300))
    expect(tool.hasSize({ ...drawing, b: at(300, 303.9) }, f)).toBe(false)
    expect(tool.hasSize({ ...drawing, b: at(300, 304.1) }, f)).toBe(true)
  })

  it('handles, drags and moves', () => {
    const drawing = placed()
    expect(tool.handles(drawing, f).map((handle) => handle.role)).toEqual(['a', 'b'])
    tool.dragHandle(drawing, placed(), 'a', at(310, 310), at(0, 0))
    tool.dragHandle(drawing, placed(), 'b', at(410, 310), at(0, 0))
    expect([drawing.a, drawing.b]).toEqual([at(310, 310), at(410, 310)])
    tool.move(drawing, placed(), HOUR, 0)
    expect(drawing.b).toEqual({ time: placed().b.time + HOUR, price: placed().b.price })
  })

  it('hit-tests arcs only on the half facing b', () => {
    const r = 100 / Math.SQRT2
    expect(tool.hitTest(placed(), f, 300 + r, 300 - r)).toBe(true)
    expect(tool.hitTest(placed(), f, 200, 300)).toBe(false) // on the circle, but behind a
    expect(tool.hitTest(placed(), f, 300 + 116 / Math.SQRT2, 300 - 116 / Math.SQRT2)).toBe(false)
  })

  it('persists and renders half-circle arcs facing b, labelled on the a→b line', () => {
    expectPersistence(tool, placed(), { a: null, b: 2, ...LEVEL_FIELDS }, OPTIONAL_LEVEL_FIELDS)
    const trace = renderCalls(tool, f, placed())
    const strokes = rounded(callsOf(trace, 'arc')).filter((call) => call.length === 5)
    expect(strokes.at(-1)).toEqual([300, 300, 100, Number((-Math.PI / 2).toFixed(6)), Number((Math.PI / 2).toFixed(6))])
    expect(rounded(callsOf(trace, 'fillText').at(-1))).toEqual(['1', 400, 300])
  })

  it('places through the layer with a drag', () => {
    const { layer, drawing } = placeThroughLayer('fibonacci-wedge', drag(300, 300, 400, 300))
    expectPlacedAndStored(layer, drawing, 'fibonacci-wedge')
  })
})

describe('fibonacci-time-extension', () => {
  const tool = fibonacciTimeExtensionTool
  const placed = (): FibonacciTimeExtensionDrawing => ({
    ...tool.create(newBase(), at(110, 400), create), a: at(110, 400), b: at(210, 300), c: at(310, 350),
  })

  it('drafts the trend a→b, then c', () => {
    const drawing = tool.create(newBase(), at(110, 400), create)
    expect(drawing).toMatchObject({ kind: 'fibonacci-time-extension', c: at(110, 400), fillOpacity: 0.08 })
    expect(tool.draft!.initialStage).toBe('trend')
    tool.updateDraft(drawing, at(210, 300), 'trend')
    expect([drawing.b, drawing.c]).toEqual([at(210, 300), at(210, 300)])
    expect(tool.draft!.release(drawing, 'trend', true, draftContext)).toBe('projection')
    tool.updateDraft(drawing, at(310, 350), 'projection')
    expect([drawing.b, drawing.c]).toEqual([at(210, 300), at(310, 350)])
    expect(tool.draft!.press(drawing, 'projection', draftContext).commit).toBe(true)
    expect(tool.draft!.press({ ...drawing, c: at(212, 300) }, 'projection', draftContext).commit).toBe(false)
  })

  it('has a size once a→b spans 4px of time', () => {
    const drawing = placed()
    expect(tool.hasSize({ ...drawing, b: at(110, 100) }, f)).toBe(false)
    expect(tool.hasSize({ ...drawing, b: at(113.9, 300) }, f)).toBe(false)
    expect(tool.hasSize({ ...drawing, b: at(114.1, 400) }, f)).toBe(true)
  })

  it('projects the a→b span from c at each ratio', () => {
    // a→b is 5 bars; c is bar 15, so 161.8% lands 8.09 bars on, at x 471.8.
    const times = timeExtensionTimes(placed())
    expect(times.map((entry) => entry.level.value)).toEqual([0, 38.2, 61.8, 100, 161.8, 261.8, 423.6])
    expect(times.map((entry) => rounded((entry.time - placed().c.time) / HOUR, 3))).toEqual([0, 1.91, 3.09, 5, 8.09, 13.09, 21.18])
    expect(rounded(f.timeToX(times[4].time), 3)).toBe(471.8)
  })

  it('handles a, b, c drag their points; move translates all three', () => {
    const drawing = placed()
    expect(tool.handles(drawing, f).map((handle) => handle.role)).toEqual(['a', 'b', 'c'])
    for (const role of ['a', 'b', 'c'] as const) {
      tool.dragHandle(drawing, placed(), role, at(500, 500), at(0, 0))
      expect(drawing[role]).toEqual(at(500, 500))
    }
    tool.move(drawing, placed(), HOUR, 2)
    for (const role of ['a', 'b', 'c'] as const) {
      expect(drawing[role]).toEqual({ time: placed()[role].time + HOUR, price: placed()[role].price + 2 })
    }
  })

  it('hit-tests its verticals, not 16px beside them', () => {
    expect(tool.hitTest(placed(), f, 471.8, 50)).toBe(true)
    expect(tool.hitTest(placed(), f, 471.8 + 16, 50)).toBe(false)
  })

  it('persists, renders verticals labelled with coefficients, and draws only the trend leg while drafting', () => {
    expectPersistence(tool, placed(), { a: 1, b: 1, c: { time: 1 }, ...LEVEL_FIELDS }, OPTIONAL_LEVEL_FIELDS)
    const trace = renderCalls(tool, f, placed())
    expect(textsOf(trace)).toEqual(['0', '0.382', '0.618', '1', '1.618', '2.618', '4.236'])
    expect(rounded(callsOf(trace, 'moveTo'), 3)).toContainEqual([471.8, 0])
    const draft: unknown[][] = []
    expect(tool.renderDraft!(recordingContext(draft), f, placed(), 'trend')).toBe(true)
    expect(rounded(callsOf(draft, 'lineTo'))).toEqual([[210, 300]])
    expect(tool.renderDraft!(recordingContext(draft), f, placed(), 'projection')).toBe(false)
  })

  it('places through the layer: a drag for a→b, then a press for c', () => {
    const { layer, drawing } = placeThroughLayer('fibonacci-time-extension', [...drag(110, 400, 210, 300), ['move', 310, 350], ...click(310, 350)])
    const placedDrawing = expectPlacedAndStored(layer, drawing, 'fibonacci-time-extension') as FibonacciTimeExtensionDrawing
    expect(xy(placedDrawing.c)).toEqual({ x: 310, y: 350 })
  })
})
