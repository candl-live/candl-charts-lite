import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Layer, SurfaceFrame } from '../types'
import { renderLayers } from './paint'

// One layer that can't draw (a drawing read from a file with a field the tool
// doesn't know, say) must not stop the layers over it, in this frame or the next.

/** A canvas that keeps count of its saved states, as a real one does. */
function canvas(): { ctx: CanvasRenderingContext2D; depth: () => number; transforms: number[][] } {
  let depth = 0
  const transforms: number[][] = []
  const ctx = {
    save: () => { depth += 1 },
    restore: () => { if (depth > 0) depth -= 1 },
    beginPath: () => undefined,
    rect: () => undefined,
    clip: () => undefined,
    setTransform: (...values: number[]) => { transforms.push(values) },
  }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, depth: () => depth, transforms }
}

const frame = {} as SurfaceFrame

afterEach(() => vi.restoreAllMocks())

describe('a layer that throws while drawing', () => {
  it('leaves the layers over it drawn, and the canvas as a paint has it', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { ctx, depth, transforms } = canvas()
    const drawn: string[] = []
    const below: Layer = { render: () => { drawn.push('below') } }
    const broken: Layer = {
      render: (context) => {
        // Stops with two states of its own still saved.
        context.save()
        context.save()
        throw new TypeError("Cannot read properties of undefined (reading 'numeralStyle')")
      },
    }
    const above: Layer = { render: () => { drawn.push('above') } }
    // A paint works one saved state deep.
    ctx.save()
    renderLayers(ctx, [below, broken, above], frame, 800, 400, 2)
    expect(drawn).toEqual(['below', 'above'])
    expect(depth()).toBe(1)
    // Scaled to the screen's pixels again.
    expect(transforms).toEqual([[2, 0, 0, 2, 0, 0]])
    expect(error).toHaveBeenCalledTimes(1)
  })

  it('is told once, not in every frame, and again after a frame that worked', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { ctx } = canvas()
    let failing = true
    const layer: Layer = { render: () => { if (failing) throw new Error('no') } }
    ctx.save()
    for (let frameNo = 0; frameNo < 5; frameNo += 1) renderLayers(ctx, [layer], frame, 800, 400, 1)
    expect(error).toHaveBeenCalledTimes(1)
    failing = false
    renderLayers(ctx, [layer], frame, 800, 400, 1)
    failing = true
    renderLayers(ctx, [layer], frame, 800, 400, 1)
    expect(error).toHaveBeenCalledTimes(2)
  })
})
