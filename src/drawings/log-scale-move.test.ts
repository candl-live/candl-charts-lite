import { describe, expect, it } from 'vitest'
import { PriceScale } from '../chart/scales'
import type { SurfaceFrame } from '../surface/types'
import { DRAWING_TOOLS } from './tools'
import { frame as testFrame, newLayer, recordingContext } from './tools/test-support'
import type { Drawing } from './types'

// Moving drawings on a log price scale: an equal price difference is a
// different distance on screen at each price there, so a drag or a nudge
// moves every price of a drawing as far on screen as the pointer went (one
// ratio for all), and the drawing keeps its shape instead of stretching.

/** The test frame on a log scale: prices 10 to 1000 over the 600px plot. */
function logFrame(): SurfaceFrame {
  const frame = testFrame()
  const scale = new PriceScale(0, 600, 10, 1000, true)
  frame.priceToY = (price) => scale.priceToY(price)
  frame.yToPrice = (y) => scale.yToPrice(y)
  frame.priceScale = scale
  return frame
}

function onLog() {
  const { layer } = newLayer()
  const frame = logFrame()
  ;(layer as unknown as { baseFrame: SurfaceFrame }).baseFrame = frame
  layer.render(recordingContext([]), frame)
  return { layer, frame }
}

/** Every handle of `drawing` on `frame`, by role. */
function handles(drawing: Drawing, frame: SurfaceFrame): Map<string, { x: number; y: number }> {
  const tool = DRAWING_TOOLS[drawing.kind] as unknown as { handles(d: Drawing, f: SurfaceFrame, data: unknown): Array<{ role: string; x: number; y: number }> }
  return new Map(tool.handles(drawing, frame, { candles: [] }).map((handle) => [handle.role, { x: handle.x, y: handle.y }]))
}

describe('moving drawings on a log price scale', () => {
  it('drags a rectangle whole: every corner goes as far on screen as the pointer', () => {
    const { layer, frame } = onLog()
    layer.setTool('rectangle')
    layer.pointerDown(110, 100)
    layer.pointerMove(310, 500)
    layer.pointerUp(310, 500)
    const placed = layer.getSelected()!
    const before = handles(placed, frame)
    // Grabbed by its top edge between two handles, 50px up.
    layer.hover(160, 100)
    layer.pointerDown(160, 100)
    layer.pointerMove(160, 75)
    layer.pointerMove(160, 50)
    layer.pointerUp(160, 50)
    const after = handles(layer.getSelected()!, frame)
    for (const [role, at] of before) {
      expect(after.get(role)!.y - at.y, role).toBeCloseTo(-50, 1)
      expect(after.get(role)!.x, role).toBeCloseTo(at.x, 6)
    }
  })

  it('drags a parallel channel’s base and width together', () => {
    // Drawn on a linear scale, then the scale turned log.
    const { layer, frame: linear } = newLayer()
    layer.render(recordingContext([]), linear)
    layer.setTool('parallel-channel')
    layer.pointerDown(110, 300)
    layer.pointerMove(310, 200)
    layer.pointerUp(310, 200)
    layer.pointerMove(210, 300)
    layer.pointerDown(210, 300)
    layer.pointerUp(210, 300)
    // A copy: the layer moves its own.
    const placed = JSON.parse(JSON.stringify(layer.getSelected())) as Drawing & { a: { time: number; price: number }; b: { time: number; price: number }; offsetPrice: number }
    const frame = logFrame()
    layer.render(recordingContext([]), frame)
    // Grabbed a quarter of the way along its base, 30px up.
    const x = frame.timeToX(placed.a.time) * 0.75 + frame.timeToX(placed.b.time) * 0.25
    const y = frame.priceToY(placed.a.price) * 0.75 + frame.priceToY(placed.b.price) * 0.25
    layer.hover(x, y)
    layer.pointerDown(x, y)
    layer.pointerMove(x, y - 15)
    layer.pointerMove(x, y - 30)
    layer.pointerUp(x, y - 30)
    const moved = layer.getSelected() as typeof placed
    const ratio = moved.a.price / placed.a.price
    expect(ratio).toBeGreaterThan(1)
    expect(moved.b.price / placed.b.price).toBeCloseTo(ratio, 9)
    expect(moved.offsetPrice / placed.offsetPrice).toBeCloseTo(ratio, 9)
    // So both its lines went the same 30px up.
    expect(frame.priceToY(moved.b.price) - frame.priceToY(placed.b.price)).toBeCloseTo(-30, 0)
    expect(frame.priceToY(moved.b.price + moved.offsetPrice) - frame.priceToY(placed.b.price + placed.offsetPrice)).toBeCloseTo(-30, 0)
  })

  it('nudges by a share of the pane’s height on screen, whole', () => {
    const { layer, frame } = onLog()
    layer.setTool('rectangle')
    layer.pointerDown(110, 100)
    layer.pointerMove(310, 500)
    layer.pointerUp(310, 500)
    const before = handles(layer.getSelected()!, frame)
    // A tenth of the 600px pane up.
    layer.nudgeSelected(0, 0.1)
    const after = handles(layer.getSelected()!, frame)
    for (const [role, at] of before) expect(after.get(role)!.y - at.y, role).toBeCloseTo(-60, 1)
  })
})
