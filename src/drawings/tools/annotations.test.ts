import { describe, expect, it } from 'vitest'
import { MAX_ANNOTATION_TEXT, type Drawing, type DrawingKind, type DrawingPoint } from '../types'
import { ARROW_DOWN_COLOR, ARROW_UP_COLOR } from './arrow-marker'
import { toolFor } from './index'
import { LINE_HIT_RADIUS } from './shared'
import { themedTextColor } from './annotation-shared'
import { THEMES } from '../../chart/themes'
import { COLORS, frame, newBase, pointAt, recordingContext, renderContext, type Trace } from './test-support'
import type { DrawingToolModule, HandleRole } from './types'

// The annotation tools, each through its module: what it creates, its
// handles, moving it, hitting it, what it stores and what it paints.

const surface = frame()
const P = pointAt(surface, 400, 300)
const FAR = 2 * LINE_HIT_RADIUS

type AnyTool = DrawingToolModule<Drawing>
const tool = (kind: DrawingKind): AnyTool => toolFor(kind) as unknown as AnyTool

function render(kind: DrawingKind, drawing: Drawing, context = renderContext()): Trace {
  const trace: Trace = []
  const ctx = recordingContext(trace)
  ctx.strokeStyle = drawing.lineColor
  trace.length = 0
  tool(kind).render(ctx, surface, drawing, context)
  return trace
}

const fillTexts = (trace: Trace): unknown[][] => trace.filter((call) => call[0] === 'fillText')

/** A drawing of `kind` placed at P (a callout's bubble 120px right, 80px up). */
function placed(kind: DrawingKind, text?: string): Drawing {
  const drawing = tool(kind).create(newBase(), P, { intervalMs: 3_600_000, frame: surface, x: 400 })
  if (kind === 'callout') tool(kind).updateDraft(drawing, pointAt(surface, 520, 220), null)
  if (text !== undefined) tool(kind).text?.set(drawing, text)
  // Hit-testing reads the size the last render measured.
  render(kind, drawing, renderContext({ isSelected: () => true }))
  return drawing
}

/** The points a drawing stores. */
function pointsOf(drawing: Drawing): Record<string, DrawingPoint> {
  const record = drawing as unknown as Record<string, unknown>
  return Object.fromEntries(['point', 'a', 'b'].filter((key) => record[key]).map((key) => [key, record[key] as DrawingPoint]))
}

interface Case {
  kind: DrawingKind
  label: string
  /** What `create` adds to the base fields. */
  shape: Record<string, unknown>
  roles: HandleRole[]
  /** A spot on it, and one well clear of it (canvas px). */
  on: (drawing: Drawing) => [number, number]
  off: (drawing: Drawing) => [number, number]
  text: 'required' | 'optional' | null
}

const TEXT_STYLE = { text: '', textColor: '#2962ff', fontSize: 14, bold: false, italic: false }

const CASES: Case[] = [
  {
    // Text sits on the candles, so it's typed in the theme's text colour.
    kind: 'text', label: 'Text', roles: ['a'], text: 'required',
    shape: { point: P, ...TEXT_STYLE, textColor: COLORS.text, boxed: false, fillColor: '#2962ff', fillOpacity: 0.12 },
    on: () => [410, 310], off: () => [400 - FAR - 2, 300 - FAR - 2],
  },
  {
    kind: 'note', label: 'Note', roles: ['a'], text: 'required',
    shape: { point: P, ...TEXT_STYLE, fillColor: '#2962ff', fillOpacity: 0.14 },
    on: () => [400, 290], off: () => [400 - FAR - 7, 290],
  },
  {
    kind: 'callout', label: 'Callout', roles: ['a', 'b'], text: 'required',
    shape: { a: P, b: P, ...TEXT_STYLE, fillColor: '#2962ff', fillOpacity: 0.14 },
    on: () => [520, 220], off: () => [400 + FAR * 2, 300 + FAR],
  },
  {
    kind: 'comment', label: 'Comment', roles: ['a'], text: 'required',
    shape: { point: P, ...TEXT_STYLE, fillColor: '#2962ff', fillOpacity: 0.14 },
    on: () => [400, 280], off: () => [400, 300 + FAR],
  },
  {
    kind: 'price-label', label: 'Price Label', roles: ['a'], text: null,
    shape: { point: P },
    on: () => [420, 300], off: () => [400 - FAR, 300],
  },
  {
    kind: 'signpost', label: 'Signpost', roles: ['a'], text: 'optional',
    shape: { point: P, ...TEXT_STYLE, fillColor: '#2962ff', fillOpacity: 0.16 },
    on: () => [400, 450], off: () => [400 - FAR, 450],
  },
  {
    kind: 'arrow-marker-up', label: 'Arrow Up', roles: ['a'], text: null,
    shape: { point: P, lineColor: ARROW_UP_COLOR },
    on: () => [400, 310], off: () => [400, 300 - FAR],
  },
  {
    kind: 'arrow-marker-down', label: 'Arrow Down', roles: ['a'], text: null,
    shape: { point: P, lineColor: ARROW_DOWN_COLOR },
    on: () => [400, 290], off: () => [400, 300 + FAR],
  },
  {
    kind: 'flag', label: 'Flag', roles: ['a'], text: 'optional',
    shape: { point: P, ...TEXT_STYLE },
    on: () => [400, 290], off: () => [400 - FAR - 2, 290],
  },
]

describe.each(CASES)('$label', ({ kind, label, shape, roles, on, off, text }) => {
  const module = tool(kind)

  it('is the annotation tool it says it is', () => {
    expect(module.kind).toBe(kind)
    expect(module.label).toBe(label)
    // An icon is drawn shapes; one that has something dim or shaded opens with its group (drawing-icons.ts).
    expect(module.icon).toMatch(/^<(path|rect|circle|g) /)
  })

  it('creates its shape, and follows the pointer while placed', () => {
    const drawing = module.create(newBase(), P, { intervalMs: 3_600_000, frame: surface, x: 400 })
    expect(drawing).toEqual({ ...newBase(), kind, ...shape })
    const next = pointAt(surface, 600, 100)
    module.updateDraft(drawing, next, null)
    const points = pointsOf(drawing)
    if (kind === 'callout') expect(points).toEqual({ a: P, b: next })
    else expect(points).toEqual({ point: next })
  })

  it('is placeable as soon as it has size', () => {
    const drawing = module.create(newBase(), P, { intervalMs: 3_600_000, frame: surface, x: 400 })
    if (kind === 'callout') {
      expect(module.placement).toBe('draft')
      expect(module.hasSize(drawing, surface)).toBe(false)
      module.updateDraft(drawing, pointAt(surface, 520, 220), null)
    } else {
      expect(module.placement).toBe('press')
    }
    expect(module.hasSize(drawing, surface)).toBe(true)
  })

  it('has a handle on each of its points, and each moves its point', () => {
    const drawing = placed(kind)
    const handles = module.handles(drawing, surface)
    expect(handles.map((handle) => handle.role)).toEqual(roles)
    const original = structuredClone(drawing)
    for (const handle of handles) {
      const to = pointAt(surface, handle.x + 40, handle.y - 30)
      module.dragHandle(drawing, original, handle.role, to, pointAt(surface, handle.x, handle.y))
      const key = handle.role === 'a' && kind !== 'callout' ? 'point' : handle.role
      expect(pointsOf(drawing)[key]).toEqual(to)
    }
    // The handles sit on the points.
    expect(module.handles(original, surface)[0]).toMatchObject({ x: 400, y: 300 })
  })

  it('moves every point by the same time and price', () => {
    const drawing = placed(kind)
    const original = structuredClone(drawing)
    module.move(drawing, original, 7_200_000, -25)
    for (const [key, point] of Object.entries(pointsOf(original))) {
      expect(pointsOf(drawing)[key]).toEqual({ time: point.time + 7_200_000, price: point.price - 25 })
    }
  })

  it('is hit on its mark and not well clear of it', () => {
    const drawing = placed(kind, text ? 'Hello' : undefined)
    expect(module.hitTest(drawing, surface, ...on(drawing))).toBe(true)
    expect(module.hitTest(drawing, surface, ...off(drawing))).toBe(false)
  })

  it('stores a valid record and refuses broken ones', () => {
    const drawing = placed(kind, text ? 'Stored' : undefined)
    const stored = JSON.parse(JSON.stringify(drawing)) as Record<string, unknown>
    expect(module.isPersisted(stored)).toBe(true)
    for (const key of Object.keys(shape)) {
      if (key === 'lineColor') continue
      const missing = { ...stored }
      delete missing[key]
      expect(module.isPersisted(missing), `without ${key}`).toBe(false)
      expect(module.isPersisted({ ...stored, [key]: typeof stored[key] === 'string' ? 5 : 'x' }), `${key} as the wrong type`).toBe(false)
    }
    if (text) {
      expect(module.isPersisted({ ...stored, text: 'x'.repeat(MAX_ANNOTATION_TEXT + 1) }), 'over-long text').toBe(false)
      expect(module.isPersisted({ ...stored, fontSize: 1000 }), 'font size out of range').toBe(false)
    }
  })

  if (text) {
    it(`declares its ${text} text, capped, and where it's typed`, () => {
      const hook = module.text!
      expect(hook.optional === true).toBe(text === 'optional')
      const drawing = placed(kind)
      hook.set(drawing, 'y'.repeat(MAX_ANNOTATION_TEXT + 10))
      expect(hook.get(drawing)).toHaveLength(MAX_ANNOTATION_TEXT)
      const anchor = hook.anchor(drawing, surface)
      expect(anchor).toMatchObject({ font: expect.stringContaining('14px'), color: kind === 'text' ? COLORS.text : '#2962ff', align: 'left' })
      expect(Number.isFinite(anchor.x) && Number.isFinite(anchor.y)).toBe(true)
    })

    it('takes text style from a style patch', () => {
      const drawing = placed(kind, 'Styled') as Drawing & Record<string, unknown>
      module.applyStylePatch?.(drawing, { textColor: '#ff0000', fontSize: 20, bold: true, italic: true, fillColor: '#00ff00', fillOpacity: 0.5 })
      expect(drawing).toMatchObject({ textColor: '#ff0000', fontSize: 20, bold: true, italic: true })
      if ('fillColor' in shape) expect(drawing).toMatchObject({ fillColor: '#00ff00', fillOpacity: 0.5 })
      else expect(drawing.fillColor).toBeUndefined()
      const trace = render(kind, drawing, renderContext({ isSelected: () => true }))
      expect(trace).toContainEqual(['=', 'font', expect.stringMatching(/^italic 700 20px /)])
    })
  } else {
    it('has no text to type', () => {
      expect(module.text).toBeUndefined()
    })
  }
})

describe('what the annotations paint', () => {
  const selected = renderContext({ isSelected: () => true })

  it('Text in the theme’s text colour follows the theme; a picked colour stays', () => {
    const drawing = placed('text', 'note') as Drawing & { textColor: string }
    drawing.textColor = THEMES.dark.text
    const light = { ...surface, colors: { ...surface.colors, text: THEMES.light.text } }
    const trace: Trace = []
    tool('text').render(recordingContext(trace), light, drawing, renderContext())
    expect(trace).toContainEqual(['=', 'fillStyle', THEMES.light.text])
    expect(themedTextColor('#ff8800', THEMES.light.text)).toBe('#ff8800')
  })

  it('Text: its lines, wrapped and left-aligned, at its point', () => {
    const drawing = placed('text', `first line\n${'word '.repeat(30).trim()}`)
    const trace = render('text', drawing)
    const lines = fillTexts(trace)
    expect(lines[0]).toEqual(['fillText', 'first line', 408, 315])
    // 400px wide: the long paragraph wraps onto more lines, each lower.
    expect(lines.length).toBeGreaterThan(2)
    expect(lines.every((call) => call[2] === 408)).toBe(true)
    expect((lines[2][3] as number) - (lines[1][3] as number)).toBe(18)
    expect(trace).toContainEqual(['=', 'textAlign', 'left'])
    expect(trace).toContainEqual(['=', 'fillStyle', COLORS.text])
    // No box until it's boxed.
    expect(trace.some((call) => call[0] === 'fill')).toBe(false)
    tool('text').applyStylePatch?.(drawing, { boxed: true })
    const boxed = render('text', drawing)
    expect(boxed.some((call) => call[0] === 'arcTo')).toBe(true)
    expect(boxed.some((call) => call[0] === 'fill')).toBe(true)
    expect(boxed.some((call) => call[0] === 'stroke')).toBe(true)
  })

  it('Text: a placeholder, dimmed, until typed into', () => {
    const trace = render('text', placed('text'))
    expect(fillTexts(trace).map((call) => call[1])).toEqual(['Text'])
    expect(trace).toContainEqual(['=', 'globalAlpha', 0.5])
  })

  it('Note: the pin always, its card only when hovered or selected', () => {
    const drawing = placed('note', 'remember this')
    const idle = render('note', drawing)
    expect(idle.some((call) => call[0] === 'quadraticCurveTo')).toBe(true)
    expect(fillTexts(idle)).toEqual([])
    expect(fillTexts(render('note', drawing, renderContext({ isHovered: () => true }))).map((call) => call[1])).toEqual(['remember this'])
    expect(fillTexts(render('note', drawing, selected)).map((call) => call[1])).toEqual(['remember this'])
  })

  it('Callout: its bubble centred on b, with an arrow to a', () => {
    const drawing = placed('callout', 'look here')
    const trace = render('callout', drawing)
    const [line] = fillTexts(trace)
    // 9 characters, 63px wide: centred on x 520 inside 8px of padding.
    expect(line).toEqual(['fillText', 'look here', 520 - 63 / 2 + 0, 220])
    expect(trace.some((call) => call[0] === 'moveTo' && call[1] === 400 && call[2] === 300)).toBe(true)
    expect(trace.filter((call) => call[0] === 'closePath').length).toBeGreaterThan(0)
  })

  it('Comment: one line until opened, the whole comment opened', () => {
    const drawing = placed('comment', 'a long comment that runs on past one line\nand a second paragraph')
    const collapsed = fillTexts(render('comment', drawing))
    expect(collapsed).toHaveLength(1)
    expect(collapsed[0][1]).toMatch(/…$/)
    const opened = fillTexts(render('comment', drawing, selected))
    expect(opened.length).toBeGreaterThan(1)
    expect(opened.map((call) => call[1]).join(' ')).toContain('second paragraph')
  })

  it('Price Label: its point\'s price, formatted to the precision', () => {
    const drawing = placed('price-label')
    const trace = render('price-label', drawing, renderContext({ precision: 2 }))
    expect(fillTexts(trace)).toEqual([['fillText', '300.00', 414, 300.5]])
    expect(fillTexts(render('price-label', drawing, renderContext({ precision: 4 })))[0][1]).toBe('300.0000')
    // Its tag points at the point.
    expect(trace).toContainEqual(['moveTo', 400, 300])
  })

  it('Signpost: a pole to the bottom, the date, and its text when it has some', () => {
    const drawing = placed('signpost')
    const trace = render('signpost', drawing)
    expect(trace).toContainEqual(['moveTo', 400, 600])
    expect(trace).toContainEqual(['lineTo', 400, 300])
    const empty = fillTexts(trace)
    expect(empty).toHaveLength(1)
    expect(empty[0][1]).toMatch(/'26/)
    tool('signpost').text!.set(drawing, 'Earnings')
    expect(fillTexts(render('signpost', drawing)).map((call) => call[1])[0]).toBe('Earnings')
  })

  it('Arrow markers: a filled arrow, tip on the point, pointing up or down', () => {
    for (const kind of ['arrow-marker-up', 'arrow-marker-down'] as const) {
      const drawing = placed(kind)
      const trace = render(kind, drawing)
      expect(trace.find((call) => call[0] === 'moveTo')).toEqual(['moveTo', 400, 300])
      const tail = trace.filter((call) => call[0] === 'lineTo').map((call) => call[2] as number)
      if (kind === 'arrow-marker-up') expect(Math.max(...tail)).toBeGreaterThan(300)
      else expect(Math.min(...tail)).toBeLessThan(300)
      expect(trace).toContainEqual(['=', 'fillStyle', kind === 'arrow-marker-up' ? ARROW_UP_COLOR : ARROW_DOWN_COLOR])
      expect(trace.some((call) => call[0] === 'fill')).toBe(true)
    }
  })

  it('Flag: a pole and its cloth, and its text beside them when it has some', () => {
    const drawing = placed('flag')
    const trace = render('flag', drawing)
    expect(trace).toContainEqual(['moveTo', 400, 300])
    expect(trace).toContainEqual(['lineTo', 415, 276 + 5.5])
    expect(fillTexts(trace)).toEqual([])
    tool('flag').text!.set(drawing, 'Entry')
    expect(fillTexts(render('flag', drawing))).toEqual([['fillText', 'Entry', 421, 276 + 5.5]])
  })
})
