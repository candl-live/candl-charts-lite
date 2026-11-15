import { describe, expect, it } from 'vitest'
import type { DrawingLayer } from './drawing-layer'
import { newLayer, recordingContext, type Trace } from './tools/test-support'
import { MAX_ANNOTATION_TEXT, type Drawing, type DrawingKind } from './types'

// Annotations through the drawing layer: placing each one, and the text API
// the inline editor (the host's text editor) types through.

function withEditor(): { layer: DrawingLayer; requests: Array<[string, boolean]> } {
  const { layer, frame } = newLayer()
  // Render once so the layer has its frame and the texts have sizes.
  layer.render(recordingContext([]), frame)
  const requests: Array<[string, boolean]> = []
  layer.onTextEdit((id, isNew) => requests.push([id, isNew]))
  return { layer, requests }
}

function place(layer: DrawingLayer, kind: DrawingKind, x = 400, y = 300): Drawing {
  layer.setTool(kind)
  layer.pointerDown(x, y)
  if (kind === 'callout') layer.pointerMove(x + 120, y - 80)
  layer.pointerUp(kind === 'callout' ? x + 120 : x, kind === 'callout' ? y - 80 : y)
  const drawing = layer.getSelected()
  if (!drawing) throw new Error(`${kind} wasn't placed`)
  return drawing
}

const textOf = (layer: DrawingLayer, id: string): string | undefined => (
  (layer.listDrawings().find((drawing) => drawing.id === id) as { text?: string } | undefined)?.text
)

describe('placing annotations through the layer', () => {
  const KINDS: Array<[DrawingKind, 'opens the editor' | 'no editor']> = [
    ['text', 'opens the editor'],
    ['note', 'opens the editor'],
    ['callout', 'opens the editor'],
    ['comment', 'opens the editor'],
    ['price-label', 'no editor'],
    // Optional text: double-click to add it.
    ['signpost', 'no editor'],
    ['arrow-marker-up', 'no editor'],
    ['arrow-marker-down', 'no editor'],
    ['flag', 'no editor'],
  ]

  it.each(KINDS)('%s: placed, selected, the tool back to the crosshair; %s', (kind, editor) => {
    const { layer, requests } = withEditor()
    const drawing = place(layer, kind)
    expect(drawing.kind).toBe(kind)
    expect(layer.getDrawingCount()).toBe(1)
    expect(layer.getTool()).toBe('crosshair')
    expect(requests).toEqual(editor === 'opens the editor' ? [[drawing.id, true]] : [])
    const trace: Trace = []
    layer.render(recordingContext(trace), (layer as unknown as { baseFrame: never }).baseFrame)
    expect(trace.length).toBeGreaterThan(0)
  })
})

describe('typing an annotation\'s text', () => {
  it('commits a new drawing\'s text into its placement\'s undo step', () => {
    const { layer } = withEditor()
    const { id } = place(layer, 'text')
    layer.commitText(id, 'hello\nworld', true)
    expect(textOf(layer, id)).toBe('hello\nworld')
    expect(layer.undo()).toBe(true)
    expect(layer.getDrawingCount()).toBe(0)
    expect(layer.undo()).toBe(false)
  })

  it('removes a new drawing committed blank, and the undo step it made', () => {
    const { layer } = withEditor()
    const { id } = place(layer, 'note')
    layer.commitText(id, '   \n ', true)
    expect(layer.getDrawingCount()).toBe(0)
    expect(layer.getSelected()).toBeNull()
    expect(layer.undo()).toBe(false)
  })

  it('removes a new drawing cancelled before any text', () => {
    const { layer } = withEditor()
    layer.setTool('trend-line')
    layer.pointerDown(100, 100)
    layer.pointerMove(200, 150)
    layer.pointerUp(200, 150)
    const before = layer.getDrawingCount()
    const { id } = place(layer, 'comment')
    layer.cancelText(id, true)
    expect(layer.getDrawingCount()).toBe(before)
    // The trend line is still the last thing to undo.
    expect(layer.undo()).toBe(true)
    expect(layer.getDrawingCount()).toBe(before - 1)
  })

  it('edits an existing drawing\'s text as a step of its own; a blank edit or a cancel keeps it', () => {
    const { layer } = withEditor()
    const { id } = place(layer, 'callout')
    layer.commitText(id, 'first', true)
    layer.commitText(id, 'second', false)
    expect(textOf(layer, id)).toBe('second')
    layer.commitText(id, '  ', false)
    layer.cancelText(id, false)
    expect(textOf(layer, id)).toBe('second')
    expect(layer.undo()).toBe(true)
    expect(textOf(layer, id)).toBe('first')
  })

  it('caps what it stores', () => {
    const { layer } = withEditor()
    const { id } = place(layer, 'text')
    layer.commitText(id, 'z'.repeat(MAX_ANNOTATION_TEXT + 100), true)
    expect(textOf(layer, id)).toHaveLength(MAX_ANNOTATION_TEXT)
  })

  it('keeps a drawing whose text is optional with none', () => {
    const { layer } = withEditor()
    const { id } = place(layer, 'signpost')
    layer.commitText(id, '', true)
    layer.cancelText(id, true)
    expect(layer.getDrawingCount()).toBe(1)
    layer.commitText(id, 'Earnings', false)
    expect(textOf(layer, id)).toBe('Earnings')
  })

  it('finds the text drawing under a double-click, unless locked, and opens it', () => {
    const { layer, requests } = withEditor()
    const { id } = place(layer, 'text')
    layer.commitText(id, 'hello', true)
    expect(layer.textDrawingAt(410, 310)).toBe(id)
    expect(layer.textDrawingAt(700, 500)).toBeNull()
    expect(layer.requestTextEdit(id)).toBe(true)
    expect(requests.at(-1)).toEqual([id, false])
    layer.updateSelected({ locked: true })
    expect(layer.textDrawingAt(410, 310)).toBeNull()
    expect(layer.requestTextEdit(id)).toBe(false)
  })

  it('says where to type: over the text, in its font, in canvas rows', () => {
    const { layer } = withEditor()
    const { id } = place(layer, 'text')
    layer.commitText(id, 'hello', true)
    layer.updateSelected({ fontSize: 20, bold: true, textColor: '#ff0000' })
    // Its point is on the candle at x 410; the text sits inside 8px of padding.
    expect(layer.textEditTarget(id)).toMatchObject({
      x: 418, y: 306, text: 'hello', color: '#ff0000', align: 'left', font: expect.stringMatching(/^700 20px /),
    })
    const marker = place(layer, 'arrow-marker-up', 600, 300)
    expect(layer.textEditTarget(marker.id)).toBeNull()
    expect(layer.requestTextEdit(marker.id)).toBe(false)
  })
})
