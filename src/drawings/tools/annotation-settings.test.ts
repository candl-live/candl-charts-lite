import { describe, expect, it } from 'vitest'
import { applyDrawingTemplate, extractDrawingSettings, validateDrawingPayload } from '../../templates/drawing-template'
import { isPersistedDrawing, normalizeDrawing } from '../drawing-layer'
import { newDrawingOf, settingsFor, settingsForKind } from '../drawing-settings'
import type {
  ArrowMarkerDrawing,
  CalloutDrawing,
  Drawing,
  DrawingKind,
  NoteDrawing,
  PriceLabelDrawing,
  SignpostDrawing,
  TextDrawing,
} from '../types'
import { lastFrame, SIGNPOST_EMOJIS } from './annotation-shared'
import { toolFor } from './index'
import { coordinatesFor, findRow, readRow, validateRowValue, writeRow, type ValueRow } from './settings-kit'
import { frame, HOUR, newBase, pointAt, recordingContext, renderContext, type Trace } from './test-support'
import type { DrawingToolModule, SettingsRow } from './types'

// The annotation tools' settings dialogs, toolbars and templates: the rows
// each declares, every new field through the settings rows, stored saves and
// renders, wrapping, pinning to the screen and the Signpost's vertical
// position, per-kind templates, and the toolbar each tool's spec makes
// (the usual, from).

const surface = frame()
const P = pointAt(surface, 400, 300)

type AnyTool = DrawingToolModule<Drawing>
const tool = (kind: DrawingKind): AnyTool => toolFor(kind) as unknown as AnyTool

function placed<D extends Drawing>(kind: DrawingKind, text?: string): D {
  const drawing = tool(kind).create(newBase(), P, { intervalMs: HOUR, frame: surface, x: 400 }) as D
  if (kind === 'callout') tool(kind).updateDraft(drawing, pointAt(surface, 520, 220), null)
  if (text !== undefined) (drawing as unknown as { text: string }).text = text
  render(drawing)
  return drawing
}

function render(drawing: Drawing, context = renderContext({ isSelected: () => true }), on = surface): Trace {
  const trace: Trace = []
  const ctx = recordingContext(trace)
  ctx.strokeStyle = drawing.lineColor
  trace.length = 0
  tool(drawing.kind).render(ctx, on, drawing, context)
  return trace
}

const calls = (trace: Trace, name: string): unknown[][] => trace.filter((call) => call[0] === name)
const writes = (trace: Trace, prop: string): unknown[] => trace.filter((call) => call[0] === '=' && call[1] === prop).map((call) => call[2])

function rowOf(drawing: Drawing, id: string): ValueRow<Drawing> {
  const row = findRow(settingsFor(drawing), id)
  if (!row) throw new Error(`${drawing.kind} has no row ${id}`)
  return row
}

/** [type, id] of every row of a tab. */
const shape = (rows: ReadonlyArray<SettingsRow<Drawing>> | undefined): string[] => (rows ?? []).map((row) => `${row.type}:${'id' in row ? row.id : row.label}`)

/** A stored copy, as loading one from storage reads it back. */
function reload<D extends Drawing>(drawing: D): D | null {
  const stored = JSON.parse(JSON.stringify(drawing)) as unknown
  return isPersistedDrawing(stored) ? normalizeDrawing(stored) as D : null
}

describe('the rows each annotation tool declares', () => {
  const tabs = (kind: DrawingKind) => {
    const settings = settingsForKind(kind)!
    return { style: shape(settings.style), text: shape(settings.text) }
  }

  it('Text: no Style tab; text style with wrap, the text, background, border and pinning', () => {
    expect(tabs('text')).toEqual({
      style: [],
      text: ['textStyle:text-style', 'text:text', 'fill:background', 'color:line', 'checkbox:pinned'],
    })
    const style = findRow(settingsForKind('text')!, 'text-style')
    expect(style?.type === 'textStyle' && style.wrap !== undefined && style.wrapWidth !== undefined).toBe(true)
  })

  it('Note: the marker on Style (and pinning); the card on Text', () => {
    expect(tabs('note')).toEqual({
      style: ['color:line', 'checkbox:pinned'],
      text: ['textStyle:text-style', 'text:text', 'fill:background', 'color:border'],
    })
  })

  it('Callout and Comment: everything on Text; only Callout wraps', () => {
    expect(tabs('callout')).toEqual({ style: [], text: ['textStyle:text-style', 'text:text', 'fill:background', 'color:line'] })
    expect(tabs('comment')).toEqual({ style: [], text: ['textStyle:text-style', 'text:text', 'fill:background', 'color:line'] })
    const wraps = (kind: DrawingKind) => {
      const row = findRow(settingsForKind(kind)!, 'text-style')
      return row?.type === 'textStyle' && row.wrap !== undefined
    }
    expect(wraps('callout')).toBe(true)
    expect(wraps('comment')).toBe(false)
  })

  it('Price Label: one Style tab with its text, background and border', () => {
    expect(tabs('price-label')).toEqual({ style: ['textStyle:text-style', 'fill:line', 'color:border'], text: [] })
  })

  it('Signpost: emoji and plate on Style, text on Text, a vertical position % coordinate', () => {
    expect(tabs('signpost')).toEqual({
      style: ['select:emoji', 'fill:background', 'color:line'],
      text: ['textStyle:text-style', 'text:text'],
    })
    const drawing = placed<SignpostDrawing>('signpost')
    expect(coordinatesFor(settingsFor(drawing), drawing)?.labels).toEqual({ price: 'vertical position %' })
  })

  it('the arrow marks: their colour on Style; label style, text and Show label on Text', () => {
    for (const kind of ['arrow-marker-up', 'arrow-marker-down'] as const) {
      expect(tabs(kind)).toEqual({ style: ['color:line'], text: ['textStyle:text-style', 'text:text', 'checkbox:show-label'] })
    }
  })

  it('Flag: its colour on Style, and a Text tab for the text it can carry', () => {
    expect(tabs('flag')).toEqual({ style: ['color:line'], text: ['textStyle:text-style', 'text:text'] })
  })

  it('keeps the stand-in row ids, so templates saved before still apply', () => {
    for (const kind of ['text', 'note', 'callout', 'comment', 'signpost', 'flag'] as const) {
      const settings = settingsForKind(kind)!
      expect(findRow(settings, 'text-style'), kind).toBeDefined()
      expect(findRow(settings, 'text'), kind).toBeDefined()
    }
    for (const kind of ['text', 'note', 'callout', 'comment', 'signpost'] as const) {
      expect(findRow(settingsForKind(kind)!, 'background')?.type, kind).toBe('fill')
    }
    // The stand-in's line row ({color, width, style, opacity}) fits the colour rows that took its id.
    const legacyLine = { color: '#ff0000', width: 2, style: 'dashed', opacity: 1 }
    for (const kind of ['text', 'note', 'callout', 'comment', 'signpost', 'flag', 'price-label', 'arrow-marker-up'] as const) {
      const row = findRow(settingsForKind(kind)!, 'line')!
      expect(validateRowValue(row, legacyLine), kind).toMatchObject({ color: '#ff0000' })
    }
  })
})

describe('the new fields through the settings rows', () => {
  it('Text: background and border follow `boxed` until set on their own', () => {
    const drawing = placed<TextDrawing>('text', 'hi')
    expect(readRow(drawing, rowOf(drawing, 'background'))).toMatchObject({ on: false })
    expect(readRow(drawing, rowOf(drawing, 'line'))).toMatchObject({ on: false, color: drawing.lineColor })
    drawing.boxed = true
    expect(readRow(drawing, rowOf(drawing, 'background'))).toMatchObject({ on: true })
    writeRow(drawing, rowOf(drawing, 'line'), { color: '#00ff00', on: false })
    expect(drawing).toMatchObject({ boxed: true, border: false, lineColor: '#00ff00' })
    expect(drawing.background).toBeUndefined()
  })

  it('Text and Callout: wrap and its width, clamped', () => {
    for (const kind of ['text', 'callout'] as const) {
      const drawing = placed<TextDrawing | CalloutDrawing>(kind, 'x')
      const row = rowOf(drawing, 'text-style')
      expect(readRow(drawing, row)).toMatchObject({ wrap: false, wrapWidth: 200 })
      writeRow(drawing, row, { ...(readRow(drawing, row) as object), wrap: true, wrapWidth: 5000 })
      expect(drawing).toMatchObject({ wrap: true, wrapWidth: 2000 })
    }
  })

  it('Note: background and border on by default, the border in its own colour', () => {
    const drawing = placed<NoteDrawing>('note', 'n')
    expect(readRow(drawing, rowOf(drawing, 'background'))).toMatchObject({ on: true, color: drawing.fillColor })
    expect(readRow(drawing, rowOf(drawing, 'border'))).toMatchObject({ on: true, color: drawing.lineColor })
    writeRow(drawing, rowOf(drawing, 'border'), { color: '#123456', on: false })
    writeRow(drawing, rowOf(drawing, 'line'), { color: '#abcdef' })
    expect(drawing).toMatchObject({ borderColor: '#123456', border: false, lineColor: '#abcdef' })
  })

  it('Price Label: text colour (readable by default), size, bold, background opacity and border', () => {
    const drawing = placed<PriceLabelDrawing>('price-label')
    expect(readRow(drawing, rowOf(drawing, 'text-style'))).toEqual({ color: '#ffffff', size: 12, bold: false, italic: false })
    expect(readRow(drawing, rowOf(drawing, 'line'))).toEqual({ color: drawing.lineColor, opacity: 1 })
    writeRow(drawing, rowOf(drawing, 'text-style'), { color: '#111111', size: 20, bold: true, italic: false })
    writeRow(drawing, rowOf(drawing, 'line'), { color: '#ff9800', opacity: 0.5 })
    writeRow(drawing, rowOf(drawing, 'border'), { color: '#000000' })
    expect(drawing).toMatchObject({ textColor: '#111111', fontSize: 20, bold: true, lineColor: '#ff9800', fillOpacity: 0.5, borderColor: '#000000' })
  })

  it('Signpost: an emoji from its list (none unsets it)', () => {
    const drawing = placed<SignpostDrawing>('signpost')
    const row = rowOf(drawing, 'emoji')
    expect(readRow(drawing, row)).toBe('')
    expect(writeRow(drawing, row, '🚀')).toBe(true)
    expect(drawing.emoji).toBe('🚀')
    expect(writeRow(drawing, row, '<b>')).toBe(false)
    writeRow(drawing, row, '')
    expect('emoji' in drawing).toBe(false)
  })

  it('arrow marks: label text, style and Show label (on unless unticked)', () => {
    const drawing = placed<ArrowMarkerDrawing>('arrow-marker-up')
    expect(readRow(drawing, rowOf(drawing, 'show-label'))).toBe(true)
    expect(readRow(drawing, rowOf(drawing, 'text'))).toBe('')
    expect(readRow(drawing, rowOf(drawing, 'text-style'))).toEqual({ color: drawing.lineColor, size: 14, bold: false, italic: false })
    writeRow(drawing, rowOf(drawing, 'text'), 'Buy')
    writeRow(drawing, rowOf(drawing, 'show-label'), false)
    writeRow(drawing, rowOf(drawing, 'text-style'), { color: '#222222', size: 16, bold: false, italic: true })
    expect(drawing).toMatchObject({ text: 'Buy', showLabel: false, textColor: '#222222', fontSize: 16, italic: true })
  })

  it('a new drawing carries none of the new fields', () => {
    for (const kind of ['text', 'note', 'callout', 'comment', 'price-label', 'signpost', 'arrow-marker-up', 'flag'] as const) {
      const drawing = newDrawingOf(kind) as unknown as Record<string, unknown>
      for (const key of ['background', 'border', 'borderColor', 'wrap', 'wrapWidth', 'pinned', 'position', 'emoji', 'showLabel']) {
        expect(key in drawing, `${kind}.${key}`).toBe(false)
      }
    }
    for (const key of ['textColor', 'fontSize', 'bold', 'italic', 'fillOpacity']) {
      expect(key in (newDrawingOf('price-label') as object), key).toBe(false)
    }
    expect('text' in (newDrawingOf('arrow-marker-up') as object)).toBe(false)
  })
})

describe('stored annotations', () => {
  it('keep their settings across a save', () => {
    const text = placed<TextDrawing>('text', 'saved')
    Object.assign(text, { background: true, border: false, wrap: true, wrapWidth: 150, pinned: { x: 0.25, y: 0.5 } })
    expect(reload(text)).toMatchObject({ background: true, border: false, wrap: true, wrapWidth: 150, pinned: { x: 0.25, y: 0.5 } })
    const label = placed<PriceLabelDrawing>('price-label')
    Object.assign(label, { textColor: '#000', fontSize: 16, bold: true, fillOpacity: 0.4, borderColor: '#fff' })
    expect(reload(label)).toMatchObject({ textColor: '#000', fontSize: 16, bold: true, fillOpacity: 0.4, borderColor: '#fff' })
    const sign = placed<SignpostDrawing>('signpost')
    Object.assign(sign, { position: 62.5, emoji: '🔥' })
    expect(reload(sign)).toMatchObject({ position: 62.5, emoji: '🔥' })
  })

  it('drop a bad setting, not the drawing', () => {
    const text = placed<TextDrawing>('text', 'kept')
    Object.assign(text, { background: 'yes', wrapWidth: 5, pinned: { x: 3, y: 0 } })
    const loaded = reload(text)!
    expect(loaded.text).toBe('kept')
    for (const key of ['background', 'wrapWidth', 'pinned']) expect(key in loaded, key).toBe(false)

    const note = placed<NoteDrawing>('note', 'n')
    Object.assign(note, { borderColor: 42, border: null })
    const loadedNote = reload(note)!
    expect('borderColor' in loadedNote || 'border' in loadedNote).toBe(false)

    const label = placed<PriceLabelDrawing>('price-label')
    Object.assign(label, { fontSize: 500, fillOpacity: -1, textColor: '' })
    const loadedLabel = reload(label)!
    for (const key of ['fontSize', 'fillOpacity', 'textColor']) expect(key in loadedLabel, key).toBe(false)

    const sign = placed<SignpostDrawing>('signpost')
    Object.assign(sign, { position: 140, emoji: '<img src=x>' })
    const loadedSign = reload(sign)!
    expect('position' in loadedSign || 'emoji' in loadedSign).toBe(false)

    const arrow = placed<ArrowMarkerDrawing>('arrow-marker-down')
    Object.assign(arrow, { text: 'x'.repeat(5000), showLabel: 'no', bold: 1 })
    const loadedArrow = reload(arrow)!
    expect(loadedArrow.text).toHaveLength(2000)
    expect('showLabel' in loadedArrow || 'bold' in loadedArrow).toBe(false)
  })
})

describe('what the settings change on the chart', () => {
  it('Text: background without border, border without background', () => {
    const drawing = placed<TextDrawing>('text', 'hello')
    const unselected = renderContext()
    expect(calls(render(drawing, unselected), 'fill')).toHaveLength(0)
    drawing.background = true
    let trace = render(drawing, unselected)
    expect(calls(trace, 'fill')).toHaveLength(1)
    expect(calls(trace, 'stroke')).toHaveLength(0)
    drawing.background = false
    drawing.border = true
    trace = render(drawing, unselected)
    expect(calls(trace, 'fill')).toHaveLength(0)
    expect(calls(trace, 'stroke')).toHaveLength(1)
  })

  it('Text: wraps at its wrap width, its box that wide', () => {
    const drawing = placed<TextDrawing>('text', 'aaaa bbbb cccc dddd eeee')
    // 7px a character: 24 characters fit the 400px default on one line.
    expect(calls(render(drawing), 'fillText')).toHaveLength(1)
    drawing.wrap = true
    drawing.wrapWidth = 70
    const texts = calls(render(drawing), 'fillText').map((call) => call[1])
    expect(texts).toEqual(['aaaa bbbb', 'cccc dddd', 'eeee'])
    // The box spans the wrap width plus padding (8px each side), from x 400.
    drawing.boxed = true
    const right = Math.max(...calls(render(drawing), 'arcTo').map((call) => Number(call[1])))
    expect(right).toBe(400 + 70 + 16)
  })

  it('Callout: wraps at its wrap width', () => {
    const drawing = placed<CalloutDrawing>('callout', 'one two three four')
    expect(calls(render(drawing), 'fillText')).toHaveLength(1)
    drawing.wrap = true
    drawing.wrapWidth = 50
    expect(calls(render(drawing), 'fillText').map((call) => call[1])).toEqual(['one two', 'three', 'four'])
  })

  it('Note: background off leaves the card clear; the border takes its own colour', () => {
    const drawing = placed<NoteDrawing>('note', 'n')
    const fills = calls(render(drawing), 'fill').length
    drawing.background = false
    expect(calls(render(drawing), 'fill').length).toBe(fills - 2)
    drawing.background = undefined
    drawing.borderColor = '#ff00ff'
    expect(writes(render(drawing), 'strokeStyle')).toContain('#ff00ff')
    drawing.border = false
    drawing.background = false
    expect(calls(render(drawing), 'stroke')).toHaveLength(0)
  })

  it('Price Label: its font, text colour, background opacity and border', () => {
    const drawing = placed<PriceLabelDrawing>('price-label')
    let trace = render(drawing)
    expect(writes(trace, 'font')).toEqual([expect.stringMatching(/^500 12px /)])
    // Its border is drawn from the start, in the line colour (what the dialog shows).
    expect(calls(trace, 'stroke')).toHaveLength(1)
    expect(writes(trace, 'strokeStyle')).toContain(drawing.lineColor)
    Object.assign(drawing, { fontSize: 20, bold: true, italic: true, textColor: '#123456', fillOpacity: 0.5, borderColor: '#654321' })
    trace = render(drawing)
    expect(writes(trace, 'font')).toEqual([expect.stringMatching(/^italic 700 20px /)])
    expect(writes(trace, 'fillStyle')).toContain('#123456')
    expect(writes(trace, 'globalAlpha')).toContain(0.5)
    expect(writes(trace, 'strokeStyle')).toContain('#654321')
    expect(calls(trace, 'stroke')).toHaveLength(1)
    // The tag grows with its text: 32px tall at 20px.
    const ys = calls(trace, 'lineTo').map((call) => Number(call[2]))
    expect(Math.max(...ys) - Math.min(...ys)).toBe(32)
  })

  it('Signpost: its emoji on the sign; at its vertical position %', () => {
    const drawing = placed<SignpostDrawing>('signpost', 'go')
    expect(calls(render(drawing), 'fillText').map((call) => call[1])).not.toContain('🚀')
    drawing.emoji = '🚀'
    expect(calls(render(drawing), 'fillText').map((call) => call[1])[0]).toBe('🚀')
    drawing.position = 75
    // The pole runs from the pane's bottom to 75% of the way up.
    const pole = calls(render(drawing), 'lineTo')[0]
    expect(pole[2]).toBe(150)
    expect(tool('signpost').handles(drawing, surface)[0].y).toBe(150)
  })

  it('arrow marks: the label past the tail while shown', () => {
    const drawing = placed<ArrowMarkerDrawing>('arrow-marker-up')
    expect(calls(render(drawing), 'fillText')).toHaveLength(0)
    drawing.text = 'Buy'
    const trace = render(drawing)
    const [label] = calls(trace, 'fillText')
    expect(label[1]).toBe('Buy')
    expect(Number(label[3])).toBeGreaterThan(300 + 13 * 1.6)
    expect(writes(trace, 'fillStyle')).toContain(drawing.lineColor)
    expect(tool('arrow-marker-up').hitTest(drawing, surface, 400, Number(label[3]))).toBe(true)
    drawing.showLabel = false
    expect(calls(render(drawing), 'fillText')).toHaveLength(0)
    const down = placed<ArrowMarkerDrawing>('arrow-marker-down')
    down.text = 'Sell'
    down.textColor = '#abcdef'
    const downTrace = render(down)
    expect(Number(calls(downTrace, 'fillText')[0][3])).toBeLessThan(300 - 13 * 1.6)
    expect(writes(downTrace, 'fillStyle')).toContain('#abcdef')
  })
})

describe('pinning Text and Note to the screen', () => {
  for (const kind of ['text', 'note'] as const) {
    it(`${kind}: stays put on screen while the chart scrolls, moves with the pointer, and anchors back`, () => {
      const drawing = placed<TextDrawing | NoteDrawing>(kind, 'pinned')
      expect(lastFrame(drawing.id)).toBe(surface)
      const pin = rowOf(drawing, 'pinned')
      expect(readRow(drawing, pin)).toBe(false)
      writeRow(drawing, pin, true)
      expect(drawing.pinned).toEqual({ x: 0.4, y: 0.5 })
      expect(readRow(drawing, pin)).toBe(true)

      // Scrolled 5 bars and 50 price units: the drawing doesn't follow.
      const scrolled = { ...frame(), timeToX: (time: number) => surface.timeToX(time) - 100, xToTime: (x: number) => surface.xToTime(x + 100), priceToY: (price: number) => 650 - price, yToPrice: (y: number) => 650 - y }
      expect(tool(kind).handles(drawing, scrolled)[0]).toMatchObject({ x: 400, y: 300 })

      // A move of one bar right and 30 down moves the pin 20px and 30px.
      const original = structuredClone(drawing)
      tool(kind).move(drawing, original, HOUR, -30)
      expect(drawing.pinned!.x).toBeCloseTo(0.42)
      expect(drawing.pinned!.y).toBeCloseTo(0.55)
      expect(drawing.point).toEqual(original.point)

      // The Coordinates tab reads and moves what's under the pin.
      const coordinates = coordinatesFor(settingsFor(drawing), drawing)!
      expect(coordinates.get(drawing)[0].price).toBeCloseTo(270)
      coordinates.set(drawing, 0, { price: 300 })
      expect(drawing.pinned!.y).toBeCloseTo(0.5)

      // Unpinned: anchored to the price and time under it.
      writeRow(drawing, pin, false)
      expect(drawing.pinned).toBeUndefined()
      expect(drawing.point.price).toBeCloseTo(300)
      expect(surface.timeToX(drawing.point.time)).toBeCloseTo(420)
    })
  }

  it('drags a pinned one\'s handle on screen', () => {
    const drawing = placed<TextDrawing>('text', 't')
    drawing.pinned = { x: 0.1, y: 0.1 }
    tool('text').dragHandle(drawing, structuredClone(drawing), 'a', pointAt(surface, 500, 120), P, surface)
    expect(drawing.pinned).toEqual({ x: 0.5, y: 0.2 })
    expect(drawing.point).toEqual(P)
  })
})

describe('Signpost vertical position', () => {
  it('reads the % it shows at, and a % set keeps it there through moves', () => {
    const drawing = placed<SignpostDrawing>('signpost')
    const coordinates = coordinatesFor(settingsFor(drawing), drawing)!
    expect(coordinates.get(drawing)).toEqual([{ price: 50, time: P.time }])
    coordinates.set(drawing, 0, { price: 80, time: P.time + HOUR })
    expect(drawing.position).toBe(80)
    expect(drawing.point.time).toBe(P.time + HOUR)
    coordinates.set(drawing, 0, { price: 130 })
    expect(drawing.position).toBe(100)
    drawing.position = 80
    const original = structuredClone(drawing)
    // 60 price units down is 60px, 10% of the 600px pane.
    tool('signpost').move(drawing, original, 0, -60)
    expect(drawing.position).toBeCloseTo(70)
  })
})

describe('per-kind templates', () => {
  const STYLED: Partial<Record<DrawingKind, Record<string, unknown>>> = {
    'text': { textColor: '#111111', fontSize: 20, bold: true, wrap: true, wrapWidth: 120, background: true, fillColor: '#222222', border: true, lineColor: '#333333' },
    'note': { lineColor: '#111111', textColor: '#222222', background: false, borderColor: '#333333', border: false },
    'callout': { textColor: '#111111', italic: true, wrap: true, wrapWidth: 90, fillColor: '#222222', fillOpacity: 0.5, lineColor: '#333333' },
    'comment': { textColor: '#111111', fontSize: 16, fillColor: '#222222', lineColor: '#333333' },
    'price-label': { textColor: '#111111', fontSize: 16, lineColor: '#222222', fillOpacity: 0.6, borderColor: '#333333' },
    'signpost': { emoji: '⭐', fillColor: '#111111', lineColor: '#222222', fontSize: 16 },
    'arrow-marker-up': { lineColor: '#111111', textColor: '#222222', showLabel: false, bold: true },
    'arrow-marker-down': { lineColor: '#111111', textColor: '#222222', fontSize: 20 },
    'flag': { lineColor: '#111111', textColor: '#222222', italic: true },
  }

  for (const [kind, style] of Object.entries(STYLED) as Array<[DrawingKind, Record<string, unknown>]>) {
    it(`${kind}: saves and applies its style, never its text`, () => {
      const source = placed<Drawing>(kind, 'source text')
      Object.assign(source, style)
      if (kind.startsWith('arrow')) (source as ArrowMarkerDrawing).text = 'source text'
      const payload = extractDrawingSettings(source)!
      expect(payload).toMatchObject({ family: 'tool', drawingKind: kind })
      expect(JSON.stringify(payload)).not.toContain('source text')
      const decoded = validateDrawingPayload(JSON.parse(JSON.stringify(payload)))
      expect(decoded.ok).toBe(true)
      const target = placed<Drawing>(kind, 'target text')
      if (kind.startsWith('arrow')) (target as ArrowMarkerDrawing).text = 'target text'
      const applied = applyDrawingTemplate(target, decoded.ok ? decoded.value : payload)!
      expect(applied).toMatchObject(style)
      expect((applied as unknown as { text: string }).text).toBe('target text')
    })
  }

  it('a template from another annotation kind does not apply', () => {
    const payload = extractDrawingSettings(placed<Drawing>('note', 'n'))!
    expect(applyDrawingTemplate(placed<Drawing>('callout', 'c'), payload)).toBeNull()
  })

  it('the emoji list is all a template can carry', () => {
    const row = findRow(settingsForKind('signpost')!, 'emoji')!
    for (const emoji of SIGNPOST_EMOJIS) expect(validateRowValue(row, emoji)).toBe(emoji)
    expect(validateRowValue(row, '💩')).toBeUndefined()
  })
})
