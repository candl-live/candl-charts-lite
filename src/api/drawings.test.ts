import { describe, expect, it } from 'vitest'
import { newLayer } from '../drawings/tools/test-support'
import type { DrawingLayer } from '../drawings/drawing-layer'
import type { DrawingKind } from '../drawings/types'
import type { SurfaceFrame } from '../surface/types'
import { resolveDrawingTool, supportedDrawingTools } from './drawings'

/** Arm `kind`, press and drag once, then click more points while it's still being placed; finish it if it's open-ended. */
function draw(layer: DrawingLayer, frame: SurfaceFrame, kind: DrawingKind): void {
  layer.setTool(kind)
  const render = (): void => layer.render({ save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {}, fillRect() {}, strokeRect() {}, rect() {}, arc() {}, arcTo() {}, closePath() {}, clip() {}, setLineDash() {}, fillText() {}, strokeText() {}, measureText: () => ({ width: 10 }), translate() {}, rotate() {}, scale() {}, quadraticCurveTo() {}, bezierCurveTo() {}, ellipse() {}, createLinearGradient: () => ({ addColorStop() {} }), drawImage() {}, setTransform() {}, getTransform: () => ({}), isPointInPath: () => false, isPointInStroke: () => false } as unknown as CanvasRenderingContext2D, frame)
  render()
  layer.pointerDown(207, 300)
  layer.hover(300, 250)
  layer.pointerMove(300, 250)
  layer.pointerUp(407, 200)
  const points: Array<[number, number]> = [[307, 350], [507, 150], [587, 330], [667, 220], [727, 380], [787, 260], [847, 300], [907, 200]]
  for (const [x, y] of points) {
    if (!layer.isDrafting()) break
    layer.hover(x, y)
    render()
    layer.pointerDown(x, y)
    layer.pointerUp(x, y)
  }
  if (layer.isDrafting()) layer.finishDraft()
}

describe('the drawing tools', () => {
  const tools = supportedDrawingTools()

  it('are listed once each, with a title and a group, without the ones typed in place', () => {
    expect(tools.length).toBeGreaterThan(60)
    expect(new Set(tools.map((tool) => tool.name)).size).toBe(tools.length)
    expect(tools.every((tool) => tool.title && tool.group)).toBe(true)
    expect(tools.some((tool) => tool.name === 'text' || tool.name === 'note')).toBe(false)
  })

  it('every one resolves by its name, in any case', () => {
    for (const tool of tools) expect(resolveDrawingTool(tool.name.toUpperCase())).toBe(tool.name)
    expect(resolveDrawingTool('no-such-tool')).toBeNull()
  })

  it('every one, armed and clicked on the chart, makes a drawing', () => {
    const failed: string[] = []
    for (const tool of tools) {
      const { layer, frame } = newLayer()
      layer.clearAll()
      const before = layer.listDrawings().length
      draw(layer, frame, tool.name as DrawingKind)
      if (layer.listDrawings().length !== before + 1) failed.push(tool.name)
      layer.clearAll()
      layer.destroy()
    }
    expect(failed).toEqual([])
  })
})
