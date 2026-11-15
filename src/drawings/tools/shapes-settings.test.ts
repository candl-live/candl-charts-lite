import { describe, expect, it } from 'vitest'
import { applyDrawingTemplate, extractDrawingSettings, validateDrawingPayload } from '../../templates/drawing-template'
import { isPersistedDrawing, normalizeDrawing } from '../drawing-layer'
import { settingsFor } from '../drawing-settings'
import type {
  ArcDrawing,
  ArrowLineDrawing,
  BrushDrawing,
  CircleDrawing,
  CurveDrawing,
  Drawing,
  EllipseDrawing,
  PolylineDrawing,
  RotatedRectangleDrawing,
  TriangleDrawing,
} from '../types'
import { arcTool } from './arc'
import { arrowLineTool } from './arrow-line'
import { BRUSH_MAX_SMOOTH, brushTool, smoothStroke } from './brush'
import { circleTool } from './circle'
import { curveExtensions, curveTool } from './curve'
import { ellipseTool } from './ellipse'
import { polylineTool } from './polyline'
import { rectangleTool } from './rectangle'
import { rotatedRectangleTool } from './rotated-rectangle'
import { coordinatesFor, readRow, toolbarSpec, valueRows, writeRow, type ValueRow } from './settings-kit'
import { callNames, clone, created, renderCalls } from './shapes-test-support'
import { dropInvalid, pointBackFrom, TEXT_FIELD_CHECKS } from './shapes-shared'
import { frame, pointAt, recordingContext, renderContext, type Trace } from './test-support'
import { triangleTool } from './triangle'
import type { DrawingToolModule, ToolSettings } from './types'

// The shapes' settings, the usual way ():
// the rows each declares, the toolbar they make, every new field read and
// written through the settings kit and kept by a save, what the chart draws
// when each is on, and per-kind templates.

const surface = frame()
const at = (x: number, y: number) => pointAt(surface, x, y)

function spec<D extends Drawing>(tool: DrawingToolModule<D>): ToolSettings<D> {
  if (!tool.settings) throw new Error(`${tool.kind} declares no settings`)
  return tool.settings
}

function row<D extends Drawing>(tool: DrawingToolModule<D>, id: string): ValueRow<D> {
  const found = valueRows(spec(tool)).find((entry) => entry.id === id)
  if (!found) throw new Error(`${tool.kind} has no row ${id}`)
  return found
}

/** [id, type] of each row of a tab. */
function shape<D>(rows: ToolSettings<D>['style'] | undefined): string[][] {
  return (rows ?? []).map((entry) => [entry.type === 'group' ? '' : entry.id, entry.type])
}

/** Through a save and a load: JSON, the layer's own check, then normalize. */
function stored<D extends Drawing>(drawing: D): D {
  const raw = JSON.parse(JSON.stringify(drawing)) as unknown
  expect(isPersistedDrawing(raw)).toBe(true)
  return normalizeDrawing(raw as Drawing) as D
}

/** The last call named `name`. */
function lastCall(trace: Trace, name: string): unknown[] | undefined {
  const calls = trace.filter((entry) => entry[0] === name)
  return calls[calls.length - 1]
}

/** Every recorded call of a render, property writes included. */
function fullTrace<D extends Drawing>(tool: DrawingToolModule<D>, drawing: D, selected = false): Trace {
  const trace: Trace = []
  tool.render(recordingContext(trace), surface, drawing, renderContext({ isSelected: () => selected }))
  return trace
}

function rotatedRectangle(): RotatedRectangleDrawing {
  const drawing = created(rotatedRectangleTool, surface, at(300, 300))
  drawing.b = at(400, 300)
  drawing.c = at(400, 250)
  return drawing
}

function triangle(): TriangleDrawing {
  const drawing = created(triangleTool, surface, at(300, 300))
  drawing.b = at(400, 300)
  drawing.c = at(350, 220)
  return drawing
}

function arc(): ArcDrawing {
  const drawing = created(arcTool, surface, at(300, 300))
  drawing.b = at(400, 300)
  drawing.c = at(350, 260)
  return drawing
}

function ellipse(): EllipseDrawing {
  const drawing = created(ellipseTool, surface, at(300, 200))
  drawing.b = at(500, 300)
  return drawing
}

function circle(): CircleDrawing {
  const drawing = created(circleTool, surface, at(400, 300))
  drawing.b = at(450, 300)
  return drawing
}

function curve(): CurveDrawing {
  const drawing = created(curveTool, surface, at(300, 300))
  drawing.b = at(500, 300)
  drawing.c = at(400, 200)
  return drawing
}

function polyline(): PolylineDrawing {
  const drawing = created(polylineTool, surface, at(300, 300))
  drawing.points = [at(300, 300), at(350, 200), at(420, 280)]
  return drawing
}

function brush(): BrushDrawing {
  const drawing = created(brushTool, surface, at(300, 300))
  drawing.points = [at(300, 300), at(310, 290), at(320, 310), at(330, 290), at(340, 310), at(350, 300)]
  return drawing
}

function arrow(): ArrowLineDrawing {
  const drawing = created(arrowLineTool, surface, at(300, 300))
  drawing.b = at(400, 250)
  return drawing
}

const ALL: Array<[string, DrawingToolModule<Drawing>, () => Drawing]> = [
  ['rotated-rectangle', rotatedRectangleTool as unknown as DrawingToolModule<Drawing>, rotatedRectangle],
  ['triangle', triangleTool as unknown as DrawingToolModule<Drawing>, triangle],
  ['arc', arcTool as unknown as DrawingToolModule<Drawing>, arc],
  ['ellipse', ellipseTool as unknown as DrawingToolModule<Drawing>, ellipse],
  ['circle', circleTool as unknown as DrawingToolModule<Drawing>, circle],
  ['curve', curveTool as unknown as DrawingToolModule<Drawing>, curve],
  ['polyline', polylineTool as unknown as DrawingToolModule<Drawing>, polyline],
  ['brush', brushTool as unknown as DrawingToolModule<Drawing>, brush],
  ['arrow-line', arrowLineTool as unknown as DrawingToolModule<Drawing>, arrow],
]

describe('the rows each shape declares', () => {
  it('closed shapes: Border and Background', () => {
    for (const tool of [rotatedRectangleTool, triangleTool, arcTool, polylineTool] as DrawingToolModule<Drawing>[]) {
      expect(shape(spec(tool).style), tool.kind).toEqual([['line', 'line'], ['background', 'fill']])
      expect(spec(tool).text, tool.kind).toBeUndefined()
      expect(valueRows(spec(tool)).map((entry) => entry.label)).toEqual(['Border', 'Background'])
    }
  })

  it('ellipse and circle: Border, Background and a Text tab without alignment', () => {
    for (const tool of [ellipseTool, circleTool] as DrawingToolModule<Drawing>[]) {
      expect(shape(spec(tool).style), tool.kind).toEqual([['line', 'line'], ['background', 'fill']])
      expect(shape(spec(tool).text), tool.kind).toEqual([['text-style', 'textStyle'], ['text', 'text']])
      const style = row(tool, 'text-style')
      expect(style.type === 'textStyle' && (style.vertical || style.horizontal)).toBeFalsy()
    }
  })

  it('curve: Line with its ends, Extend, Background', () => {
    expect(shape(spec(curveTool).style)).toEqual([['line', 'line'], ['extend', 'select'], ['background', 'fill']])
    const line = row(curveTool, 'line')
    expect(line.type === 'line' && line.ends).toBeTruthy()
  })

  it('brush: Line with its ends, Smoothing, Background, and no Coordinates tab', () => {
    expect(shape(spec(brushTool).style)).toEqual([['line', 'line'], ['smooth', 'number'], ['background', 'fill']])
    const drawing = brush()
    expect(coordinatesFor(spec(brushTool), drawing)).toBeNull()
  })

  it('arrow: the trend line’s dialog', () => {
    expect(shape(spec(arrowLineTool).style)).toEqual([
      ['line', 'line'], ['extend', 'select'], ['middle-point', 'checkbox'], ['price-labels', 'checkbox'],
      ['stats', 'checklist'], ['stats-position', 'select'], ['always-show-stats', 'checkbox'],
    ])
    expect(shape(spec(arrowLineTool).text)).toEqual([['text-style', 'textStyle'], ['text', 'text']])
  })

  it('reads a new drawing’s defaults: what it draws', () => {
    expect(readRow(ellipse(), row(ellipseTool, 'background'))).toMatchObject({ on: true })
    expect(readRow(arc(), row(arcTool, 'background'))).toMatchObject({ on: false })
    expect(readRow(ellipse(), row(ellipseTool, 'text-style'))).toEqual({ color: '#2962ff', size: 14, bold: false, italic: false })
    expect(readRow(curve(), row(curveTool, 'line'))).toMatchObject({ left: 'normal', right: 'normal' })
    expect(readRow(curve(), row(curveTool, 'extend'))).toBe('none')
    expect(readRow(brush(), row(brushTool, 'smooth'))).toBe(0)
    expect(readRow(brush(), row(brushTool, 'line'))).toMatchObject({ left: 'normal', right: 'normal' })
    // The arrow's right end reads as the arrow it draws.
    expect(readRow(arrow(), row(arrowLineTool, 'line'))).toMatchObject({ left: 'normal', right: 'arrow' })
    expect(readRow(arrow(), row(arrowLineTool, 'stats-position'))).toBe('right')
  })

  it('keeps the new fields off a new drawing', () => {
    for (const [kind, tool] of ALL) {
      const fresh = created(tool, surface, at(300, 300)) as unknown as Record<string, unknown>
      for (const key of ['text', 'extendLeft', 'extendRight', 'leftEnd', 'rightEnd', 'smooth', 'middlePoint', 'stats']) {
        expect(key in fresh, `${kind}.${key}`).toBe(false)
      }
    }
  })
})

describe('the toolbar each makes (the usual layout’s)', () => {
  /** The toolbar's buttons, in the usual ids. */
  function buttons(tool: DrawingToolModule<Drawing>): string[] {
    const bar = toolbarSpec(spec(tool))
    const parts = bar.line?.parts ?? []
    return [
      ...(parts.includes('color') ? ['line-tool-color'] : []),
      ...(bar.fill ? ['background-color'] : []),
      ...(bar.text ? ['text-color'] : []),
      ...(parts.includes('width') ? ['line-tool-width'] : []),
      ...(parts.includes('style') ? ['style'] : []),
      ...bar.toggles.map((toggle) => `toggle-${toggle.id}`),
    ]
  }

  it.each([
    ['rectangle', rectangleTool, ['line-tool-color', 'background-color', 'text-color', 'line-tool-width', 'style']],
    ['ellipse', ellipseTool, ['line-tool-color', 'background-color', 'text-color', 'line-tool-width']],
    ['circle', circleTool, ['line-tool-color', 'background-color', 'text-color', 'line-tool-width']],
    ['rotated-rectangle', rotatedRectangleTool, ['line-tool-color', 'background-color', 'line-tool-width']],
    ['triangle', triangleTool, ['line-tool-color', 'background-color', 'line-tool-width']],
    ['arc', arcTool, ['line-tool-color', 'background-color', 'line-tool-width']],
    ['polyline', polylineTool, ['line-tool-color', 'background-color', 'line-tool-width', 'style']],
    ['curve', curveTool, ['line-tool-color', 'line-tool-width', 'style']],
    ['brush', brushTool, ['line-tool-color', 'line-tool-width']],
    ['arrow-line', arrowLineTool, ['line-tool-color', 'text-color', 'line-tool-width', 'style']],
  ] as Array<[string, DrawingToolModule<Drawing>, string[]]>)('%s', (_kind, tool, expected) => {
    expect(buttons(tool)).toEqual(expected)
  })
})

describe('new fields through the settings kit and a save', () => {
  it('ellipse and circle text', () => {
    for (const [tool, make] of [[ellipseTool, ellipse], [circleTool, circle]] as Array<[DrawingToolModule<Drawing>, () => Drawing]>) {
      const drawing = make()
      expect(writeRow(drawing, row(tool, 'text'), 'Range')).toBe(true)
      expect(writeRow(drawing, row(tool, 'text-style'), { color: 'red', size: 20, bold: true, italic: true })).toBe(true)
      expect(drawing).toMatchObject({ text: 'Range', textColor: 'red', fontSize: 20, bold: true, italic: true })
      expect(stored(drawing)).toEqual(drawing)
      // A broken text field is dropped; the drawing stays.
      const broken = { ...clone(drawing), fontSize: 'big', bold: 1 } as unknown as Drawing
      const loaded = stored(broken) as unknown as Record<string, unknown>
      expect(loaded.fontSize).toBeUndefined()
      expect(loaded.bold).toBeUndefined()
      expect(loaded.text).toBe('Range')
    }
  })

  it('background on and off with its colour and transparency', () => {
    const drawing = triangle()
    expect(writeRow(drawing, row(triangleTool, 'background'), { color: '#00ff00', opacity: 0.5, on: false })).toBe(true)
    expect(drawing).toMatchObject({ fillColor: '#00ff00', fillOpacity: 0.5, background: false })
    expect(stored(drawing)).toEqual(drawing)
  })

  it('curve: ends and extend', () => {
    const drawing = curve()
    writeRow(drawing, row(curveTool, 'line'), { color: '#ff0000', width: 2, style: 'dashed', left: 'arrow', right: 'arrow' })
    writeRow(drawing, row(curveTool, 'extend'), 'both')
    expect(drawing).toMatchObject({ lineStyle: 'dashed', leftEnd: 'arrow', rightEnd: 'arrow', extendLeft: true, extendRight: true })
    expect(stored(drawing)).toEqual(drawing)
    const loaded = stored({ ...clone(drawing), leftEnd: 'spear', extendRight: 'yes' } as unknown as CurveDrawing)
    expect(loaded.leftEnd).toBeUndefined()
    expect(loaded.extendRight).toBeUndefined()
    expect(loaded.rightEnd).toBe('arrow')
  })

  it('brush: ends and smoothing, clamped', () => {
    const drawing = brush()
    writeRow(drawing, row(brushTool, 'line'), { color: '#ff0000', width: 2, style: 'solid', left: 'arrow', right: 'normal' })
    expect(writeRow(drawing, row(brushTool, 'smooth'), 99)).toBe(true)
    expect(drawing).toMatchObject({ leftEnd: 'arrow', rightEnd: 'normal', smooth: BRUSH_MAX_SMOOTH })
    expect(writeRow(drawing, row(brushTool, 'smooth'), 'lots')).toBe(false)
    expect(stored(drawing)).toEqual(drawing)
    expect(stored({ ...clone(drawing), smooth: -3 }).smooth).toBeUndefined()
  })

  it('arrow: every trend line setting, the right end turned plain', () => {
    const drawing = arrow()
    writeRow(drawing, row(arrowLineTool, 'line'), { color: '#ff0000', width: 2, style: 'solid', left: 'arrow', right: 'normal' })
    writeRow(drawing, row(arrowLineTool, 'extend'), 'right')
    writeRow(drawing, row(arrowLineTool, 'middle-point'), true)
    writeRow(drawing, row(arrowLineTool, 'price-labels'), true)
    writeRow(drawing, row(arrowLineTool, 'stats'), ['bars', 'price-range'])
    writeRow(drawing, row(arrowLineTool, 'stats-position'), 'center')
    writeRow(drawing, row(arrowLineTool, 'always-show-stats'), true)
    writeRow(drawing, row(arrowLineTool, 'text'), 'Target')
    expect(drawing).toMatchObject({
      leftEnd: 'arrow', rightEnd: 'normal', extendLeft: false, extendRight: true, middlePoint: true, priceLabels: true,
      stats: ['price-range', 'bars'], statsPosition: 'center', alwaysShowStats: true, text: 'Target',
    })
    expect(readRow(drawing, row(arrowLineTool, 'line'))).toMatchObject({ right: 'normal' })
    expect(stored(drawing)).toEqual(drawing)
    const loaded = stored({ ...clone(drawing), stats: ['bars', 'teapot'], statsPosition: 'up', textAlignV: 3 } as unknown as ArrowLineDrawing)
    expect(loaded.stats).toBeUndefined()
    expect(loaded.statsPosition).toBeUndefined()
    expect(loaded.textAlignV).toBeUndefined()
    expect(loaded.middlePoint).toBe(true)
  })

  it('leaves a drawing with nothing bad untouched (the same object)', () => {
    const drawing = arrow()
    expect(dropInvalid(drawing, TEXT_FIELD_CHECKS)).toBe(drawing)
  })
})

describe('what the chart draws', () => {
  it('ellipse and circle: their text in the middle, in its style', () => {
    const plain = renderCalls(ellipseTool, surface, ellipse())
    expect(callNames(plain)).not.toContain('fillText')
    const drawing = ellipse()
    drawing.text = 'Zone'
    drawing.textColor = '#ff0000'
    drawing.bold = true
    const trace = fullTrace(ellipseTool, drawing)
    // The box 300..500 × 200..300 on screen: its middle.
    expect(trace).toContainEqual(['fillText', 'Zone', 400, 250])
    expect(trace).toContainEqual(['=', 'fillStyle', '#ff0000'])
    expect(trace.some((entry) => entry[0] === '=' && entry[1] === 'font' && String(entry[2]).startsWith('700 14px'))).toBe(true)
    const round = circle()
    round.text = 'Two\nlines'
    const texts = fullTrace(circleTool, round).filter((entry) => entry[0] === 'fillText')
    expect(texts.map((entry) => entry[2])).toEqual([400, 400])
    // Centred about the circle's centre (y 300) both lines together.
    const ys = texts.map((entry) => entry[3] as number)
    expect((ys[0] + ys[1]) / 2).toBeCloseTo(300)
  })

  it('background off: no fill', () => {
    const drawing = triangle()
    expect(callNames(renderCalls(triangleTool, surface, drawing))).toContain('fill')
    drawing.background = false
    expect(callNames(renderCalls(triangleTool, surface, drawing))).not.toContain('fill')
  })

  it('curve: an extension runs on along the tangent to the plot’s edge', () => {
    const drawing = curve()
    expect(curveExtensions(drawing, surface)).toEqual([])
    drawing.extendRight = true
    const [run] = curveExtensions(drawing, surface)
    // b is (500, 300) and the control point (400, 100): it runs on down and
    // right, at that slope, to the plot's bottom.
    expect(run.from).toEqual({ x: 500, y: 300 })
    expect(run.to.x).toBeCloseTo(650)
    expect(run.to.y).toBeCloseTo(600)
    const calls = renderCalls(curveTool, surface, drawing)
    expect(calls.slice(-4).map((entry) => entry[0])).toEqual(['beginPath', 'moveTo', 'lineTo', 'stroke'])
    // The extension is hit too.
    expect(curveTool.hitTest(drawing, surface, 600, 500)).toBe(true)
    drawing.extendRight = false
    expect(curveTool.hitTest(drawing, surface, 600, 500)).toBe(false)
    drawing.extendLeft = true
    expect(curveExtensions(drawing, surface)[0].from).toEqual({ x: 300, y: 300 })
  })

  it('curve: arrowheads at its ends, pointing out along it', () => {
    const drawing = curve()
    expect(callNames(renderCalls(curveTool, surface, drawing))).not.toContain('fill')
    drawing.rightEnd = 'arrow'
    const calls = renderCalls(curveTool, surface, drawing)
    const fills = calls.filter((entry) => entry[0] === 'fill')
    expect(fills).toHaveLength(1)
    // The head's tip is b, and it opens upward (back toward the control point).
    const tip = lastCall(calls, 'moveTo')
    expect(tip).toEqual(['moveTo', 500, 300])
    const corners = calls.slice(-5).filter((entry) => entry[0] === 'lineTo').map((entry) => entry[2] as number)
    expect(corners.every((y) => y < 300)).toBe(true)
    drawing.leftEnd = 'arrow'
    expect(renderCalls(curveTool, surface, drawing).filter((entry) => entry[0] === 'fill')).toHaveLength(2)
  })

  it('brush: arrowheads at either end', () => {
    const drawing = brush()
    expect(callNames(renderCalls(brushTool, surface, drawing))).not.toContain('fill')
    drawing.rightEnd = 'arrow'
    const calls = renderCalls(brushTool, surface, drawing)
    expect(calls.filter((entry) => entry[0] === 'fill')).toHaveLength(1)
    expect(lastCall(calls, 'moveTo')).toEqual(['moveTo', 350, 300])
    drawing.leftEnd = 'arrow'
    const both = renderCalls(brushTool, surface, drawing)
    expect(both.filter((entry) => entry[0] === 'fill')).toHaveLength(2)
    expect(both.filter((entry) => entry[0] === 'moveTo').slice(1).map((entry) => entry.slice(1))).toEqual([[300, 300], [350, 300]])
  })

  it('brush: smoothing evens the stroke out, keeping its ends', () => {
    const drawing = brush()
    const ys = (trace: Trace) => trace.filter((entry) => entry[0] === 'moveTo' || entry[0] === 'lineTo').map((entry) => entry[2] as number)
    const raw = ys(renderCalls(brushTool, surface, drawing))
    expect(raw).toEqual([300, 290, 310, 290, 310, 300])
    drawing.smooth = 1
    const smooth = ys(renderCalls(brushTool, surface, drawing))
    expect(smooth[0]).toBe(300)
    expect(smooth[smooth.length - 1]).toBe(300)
    const spread = (values: number[]) => Math.max(...values) - Math.min(...values)
    expect(spread(smooth)).toBeLessThan(spread(raw))
  })

  it('arrow: heads per end, plain right end, extension, middle point, price labels, stats and text', () => {
    const drawing = arrow()
    const defaults = callNames(renderCalls(arrowLineTool, surface, drawing))
    expect(defaults).toEqual(['beginPath', 'moveTo', 'lineTo', 'stroke', 'beginPath', 'moveTo', 'lineTo', 'lineTo', 'closePath', 'fill'])
    drawing.rightEnd = 'normal'
    expect(callNames(renderCalls(arrowLineTool, surface, drawing))).toEqual(['beginPath', 'moveTo', 'lineTo', 'stroke'])
    // Plain to the tip itself.
    expect(renderCalls(arrowLineTool, surface, drawing)[2]).toEqual(['lineTo', 400, 250])
    drawing.leftEnd = 'arrow'
    expect(callNames(renderCalls(arrowLineTool, surface, drawing)).filter((name) => name === 'fill')).toHaveLength(1)
    delete drawing.rightEnd
    expect(callNames(renderCalls(arrowLineTool, surface, drawing)).filter((name) => name === 'fill')).toHaveLength(2)

    const extended = arrow()
    extended.extendRight = true
    const segments = renderCalls(arrowLineTool, surface, extended).filter((entry) => entry[0] === 'lineTo')
    // The shaft, then the run from b to the right edge (slope −½).
    expect(segments[1]).toEqual(['lineTo', 1000, -50])
    expect(arrowLineTool.hitTest(extended, surface, 800, 50)).toBe(true)
    expect(arrowLineTool.hitTest(arrow(), surface, 800, 50)).toBe(false)

    const extras = arrow()
    extras.middlePoint = true
    extras.priceLabels = true
    extras.text = 'Go'
    const trace = fullTrace(arrowLineTool, extras)
    expect(trace).toContainEqual(['arc', 350, 275, 3.5, 0, Math.PI * 2])
    const texts = trace.filter((entry) => entry[0] === 'fillText').map((entry) => entry[1])
    expect(texts).toEqual(['300.00', '350.00', 'Go'])

    const stats = arrow()
    stats.stats = ['bars']
    expect(fullTrace(arrowLineTool, stats).some((entry) => entry[0] === 'fillText')).toBe(false)
    expect(fullTrace(arrowLineTool, stats, true).some((entry) => entry[0] === 'fillText' && String(entry[1]).includes('bars'))).toBe(true)
    stats.alwaysShowStats = true
    expect(fullTrace(arrowLineTool, stats).some((entry) => entry[0] === 'fillText')).toBe(true)
  })
})

describe('geometry', () => {
  it('smoothStroke averages each point with its neighbours, ends fixed', () => {
    const points = [{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 0 }, { x: 30, y: 10 }, { x: 40, y: 0 }]
    expect(smoothStroke(points, 0)).toEqual(points)
    const smooth = smoothStroke(points, 1)
    expect(smooth[0]).toEqual({ x: 0, y: 0 })
    expect(smooth[4]).toEqual({ x: 40, y: 0 })
    expect(smooth[1]).toEqual({ x: 10, y: 10 / 3 })
    expect(smooth[2]).toEqual({ x: 20, y: 20 / 3 })
    // A wider reach is capped by the ends.
    expect(smoothStroke(points, 5)[1]).toEqual(smooth[1])
    expect(smoothStroke(points.slice(0, 2), 3)).toEqual(points.slice(0, 2))
  })

  it('pointBackFrom finds the first point far enough from an end', () => {
    const points = [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 12, y: 0 }, { x: 30, y: 0 }]
    expect(pointBackFrom(points, true, 10)).toEqual({ x: 12, y: 0 })
    expect(pointBackFrom(points, false, 10)).toEqual({ x: 12, y: 0 })
    expect(pointBackFrom(points, false, 100)).toEqual({ x: 0, y: 0 })
    expect(pointBackFrom(points.slice(0, 1), true)).toBeNull()
  })
})

describe('templates per kind', () => {
  it.each(ALL)('%s: saved from one, applied to another, geometry and text left alone', (kind, tool, make) => {
    const source = make() as Drawing & Record<string, unknown>
    source.lineColor = '#123456'
    source.lineWidth = 3
    const settings = spec(tool)
    if (valueRows(settings).some((entry) => entry.id === 'background')) {
      writeRow(source, row(tool, 'background'), { color: '#00ff00', opacity: 0.4, on: false })
    }
    if (kind === 'curve' || kind === 'arrow-line') writeRow(source, row(tool, 'extend'), 'left')
    if (kind === 'brush') writeRow(source, row(tool, 'smooth'), 4)
    if (kind === 'curve' || kind === 'brush' || kind === 'arrow-line') {
      writeRow(source, row(tool, 'line'), { color: '#123456', width: 3, style: 'dotted', left: 'arrow', right: 'normal' })
    }
    if (settings.text) {
      writeRow(source, row(tool, 'text-style'), { color: '#abcdef', size: 20, bold: true, italic: false })
      source.text = 'mine'
    }
    const payload = extractDrawingSettings(source)!
    expect(payload).toMatchObject({ family: 'tool', drawingKind: kind })
    const decoded = validateDrawingPayload(JSON.parse(JSON.stringify(payload)))
    expect(decoded.ok).toBe(true)
    const target = make() as Drawing & Record<string, unknown>
    target.id = 'other'
    if (settings.text) target.text = 'theirs'
    const applied = applyDrawingTemplate(target, decoded.ok ? decoded.value : payload)! as Drawing & Record<string, unknown>
    expect(applied).toMatchObject({ id: 'other', lineColor: '#123456', lineWidth: 3 })
    for (const entry of valueRows(settings).filter((value) => value.type !== 'text')) {
      expect(readRow(applied, entry), `${kind} ${entry.id}`).toEqual(readRow(source, entry))
    }
    if (settings.text) expect(applied.text).toBe('theirs')
    expect(settingsFor(applied)).toBe(settings)
  })
})
