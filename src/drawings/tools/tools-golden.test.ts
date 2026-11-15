import { describe, expect, it } from 'vitest'
import type { SurfaceFrame } from '../../surface/types'
import { type DrawingLayer, isPersistedDrawing, normalizeDrawing } from '../drawing-layer'
import type { Drawing, DrawingTool } from '../types'
import { newLayer, recordingContext, type Trace } from './test-support'

// Golden traces for every drawing tool, driven through the layer's public API
// on fixed mock candles and a fixed mock viewport: what each placement
// produces, every canvas call its render makes (to a recording context), the
// cursor a grid of hovers reports (hit-testing), what each handle drag, a
// nudge and a style patch do, and whether its stored shape round-trips. The
// snapshots were recorded from the code before the tools were split into
// src/drawings/tools/, so they pin the split to identical behaviour.

/** A drawing as JSON with its random ids (its own, its levels') blanked. */
function clean(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value ?? null, (key, entry) => (key === 'id' ? '#' : entry)))
}

function render(layer: DrawingLayer, surface: SurfaceFrame): Trace {
  const trace: Trace = []
  layer.render(recordingContext(trace), surface)
  return trace
}

type Step = ['down' | 'move' | 'up' | 'render', number, number]

interface Placement {
  tool: DrawingTool
  steps: Step[]
}

const press = (x: number, y: number): Step[] => [['down', x, y], ['up', x, y]]

const PLACEMENTS: Placement[] = [
  { tool: 'trend-line', steps: [['down', 207, 300], ['move', 300, 250], ['render', 0, 0], ['up', 407, 200]] },
  { tool: 'parallel-channel', steps: [['down', 207, 300], ['move', 300, 250], ['up', 407, 200], ['move', 300, 350], ['render', 0, 0], ...press(300, 350)] },
  { tool: 'fibonacci-retracement', steps: [['down', 207, 400], ['move', 400, 300], ['up', 607, 200]] },
  { tool: 'fibonacci-extension', steps: [['down', 207, 400], ['move', 300, 300], ['render', 0, 0], ['up', 407, 200], ['move', 507, 300], ['render', 0, 0], ...press(507, 300)] },
  { tool: 'fibonacci-time-zones', steps: [['down', 107, 300], ['move', 150, 290], ['up', 207, 280]] },
  { tool: 'elliott-impulse', steps: [...press(107, 400), ...press(207, 300), ['move', 267, 330], ['render', 0, 0], ...press(287, 350), ...press(447, 150), ...press(527, 250), ...press(667, 90)] },
  { tool: 'elliott-corrective', steps: [...press(107, 200), ...press(267, 350), ...press(387, 260), ['move', 500, 420], ['render', 0, 0], ...press(547, 420)] },
  { tool: 'elliott-triangle', steps: [...press(107, 100), ...press(207, 400), ...press(307, 180), ...press(407, 350), ...press(507, 220), ...press(607, 300)] },
  { tool: 'elliott-double-combo', steps: [...press(107, 450), ...press(207, 300), ...press(307, 380), ...press(407, 250)] },
  { tool: 'elliott-triple-combo', steps: [...press(107, 450), ...press(187, 300), ...press(267, 380), ...press(347, 250), ...press(427, 330), ...press(507, 200)] },
  { tool: 'long-position', steps: press(207, 300) },
  { tool: 'short-position', steps: press(407, 310) },
  { tool: 'vertical-line', steps: press(507, 100) },
  { tool: 'horizontal-line', steps: press(307, 150) },
]

function place(layer: DrawingLayer, surface: SurfaceFrame, placement: Placement): { drawing: Drawing | null; drafts: Trace[] } {
  layer.setTool(placement.tool)
  const drafts: Trace[] = []
  for (const [kind, x, y] of placement.steps) {
    if (kind === 'down') layer.pointerDown(x, y)
    else if (kind === 'move') {
      layer.hover(x, y)
      layer.pointerMove(x, y)
    } else if (kind === 'up') layer.pointerUp(x, y)
    else drafts.push(render(layer, surface))
  }
  return { drawing: layer.getSelected(), drafts }
}

/** The cursor at every 25px of the plot: what hit-testing picks there. */
function hoverGrid(layer: DrawingLayer): string {
  const rows: string[] = []
  for (let y = 0; y <= 600; y += 25) {
    let row = ''
    for (let x = 0; x <= 1000; x += 25) {
      const cursor = layer.hover(x, y)
      row += cursor === 'grab' ? 'G' : cursor === 'move' ? 'M' : cursor === 'pointer' ? 'P' : '.'
    }
    rows.push(row)
  }
  layer.leave()
  return rows.join('\n')
}

function handlesOf(layer: DrawingLayer, drawing: Drawing, surface: SurfaceFrame): Array<{ x: number; y: number; role: string }> {
  return (layer as unknown as { handlesFor(d: Drawing, f: SurfaceFrame): Array<{ x: number; y: number; role: string }> }).handlesFor(drawing, surface)
}

describe('drawing tools — golden behaviour', () => {

  for (const placement of PLACEMENTS) {
    describe(placement.tool, () => {
      it('places, renders and hit-tests', () => {
        const { layer, frame: surface } = newLayer()
        const { drawing, drafts } = place(layer, surface, placement)
        expect(clean(drawing)).toMatchSnapshot('placed')
        expect(layer.getTool()).toMatchSnapshot('tool after')
        expect(drafts).toMatchSnapshot('draft renders')
        expect(render(layer, surface)).toMatchSnapshot('render selected')
        expect(hoverGrid(layer)).toMatchSnapshot('hover grid selected')
        // Hovered, not selected: Elliott waves show their 0 label.
        const handle = drawing ? handlesOf(layer, drawing, surface)[0] : null
        layer.selectIds([])
        if (handle) layer.hover(handle.x, handle.y)
        expect(render(layer, surface)).toMatchSnapshot('render hovered')
        layer.leave()
        expect(render(layer, surface)).toMatchSnapshot('render idle')
        expect(hoverGrid(layer)).toMatchSnapshot('hover grid idle')
      })

      it('drags handles and the body, nudges and patches', () => {
        const { layer, frame: surface } = newLayer()
        const { drawing } = place(layer, surface, placement)
        if (!drawing) throw new Error('nothing placed')
        const results: Record<string, unknown> = {}
        for (const handle of handlesOf(layer, drawing, surface)) {
          layer.selectIds([drawing.id])
          layer.pointerDown(handle.x, handle.y)
          layer.pointerMove(handle.x + 43, handle.y - 31)
          layer.pointerUp(handle.x + 43, handle.y - 31)
          results[`handle ${handle.role}`] = clean(layer.getSelected())
          layer.undo()
        }
        // The body: the first spot (off its handles) whose cursor says move.
        layer.selectIds([drawing.id])
        let body: [number, number] | null = null
        for (let y = 0; y <= 600 && !body; y += 5) {
          for (let x = 0; x <= 1000 && !body; x += 5) {
            if (layer.hover(x, y) === 'move') body = [x, y]
          }
        }
        layer.leave()
        results.bodyAt = body
        if (body) {
          layer.pointerDown(...body)
          layer.pointerMove(body[0] + 60, body[1] + 40)
          layer.pointerUp(body[0] + 60, body[1] + 40)
          results.body = clean(layer.getSelected())
          layer.undo()
        }
        layer.selectIds([drawing.id])
        layer.nudgeSelected(2, 0.05)
        results.nudge = clean(layer.getSelected())
        layer.undo()
        layer.selectIds([drawing.id])
        layer.updateSelected({
          lineColor: '#ff0000', lineOpacity: 0.5, lineWidth: 3, lineStyle: 'dashed',
          fillColor: '#00ff00', fillOpacity: 1.7, midline: false, fillsHidden: true, linesHidden: true,
          extendLeft: true, extendRight: true, degree: 'primary', intervalVisibility: 'current-only',
        })
        results.patched = clean(layer.getSelected())
        results.patchedRender = render(layer, surface)
        layer.undo()
        layer.selectIds([drawing.id])
        layer.duplicateSelected()
        results.duplicate = clean(layer.getSelected())
        expect(results).toMatchSnapshot()
      })

      it('round-trips its stored shape', () => {
        const { layer, frame: surface } = newLayer()
        const { drawing } = place(layer, surface, placement)
        if (!drawing) throw new Error('nothing placed')
        const stored = JSON.parse(JSON.stringify(drawing)) as Record<string, unknown>
        const checks: Record<string, unknown> = { whole: isPersistedDrawing(stored) }
        for (const key of Object.keys(stored)) {
          const broken = { ...stored }
          delete broken[key]
          checks[`without ${key}`] = isPersistedDrawing(broken)
          checks[`${key} as text`] = isPersistedDrawing({ ...stored, [key]: 'x' })
        }
        checks.unknownKind = isPersistedDrawing({ ...stored, kind: 'toString' })
        const legacy = { ...stored }
        delete legacy.degree
        delete legacy.intervalVisibility
        delete legacy.createdIntervalMs
        checks.normalized = clean(normalizeDrawing(legacy as unknown as Drawing))
        expect(checks).toMatchSnapshot()
      })
    })
  }

  it('measure', () => {
    const { layer, frame: surface } = newLayer()
    layer.setTool('measure')
    layer.pointerDown(207, 300)
    layer.pointerMove(300, 250)
    const during = render(layer, surface)
    layer.pointerUp(407, 200)
    expect({ during, after: render(layer, surface), tool: layer.getTool() }).toMatchSnapshot()
    // Shift+press measures from the crosshair and keeps the tool.
    layer.pointerDown(607, 400, 'mouse', true)
    layer.pointerMove(807, 450)
    layer.pointerUp(807, 450)
    expect({ quick: render(layer, surface), tool: layer.getTool() }).toMatchSnapshot()
  })

  it('a press too small to size a drawing leaves it drafting, and Escape-style cancel drops it', () => {
    const { layer, frame: surface } = newLayer()
    const summary: Record<string, unknown> = {}
    for (const tool of ['trend-line', 'parallel-channel', 'fibonacci-extension', 'elliott-impulse', 'fibonacci-time-zones'] as const) {
      layer.setTool(tool)
      layer.pointerDown(300, 300)
      layer.pointerUp(301, 300)
      layer.pointerDown(302, 260)
      summary[tool] = { drafting: layer.isDrafting(), count: layer.getDrawingCount(), render: render(layer, surface) }
      layer.cancelDraft()
      summary[`${tool} after cancel`] = layer.isDrafting()
    }
    expect(summary).toMatchSnapshot()
  })
})
