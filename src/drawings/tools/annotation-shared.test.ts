import { describe, expect, it } from 'vitest'
import {
  annotationFont,
  applyAnnotationPatch,
  capText,
  drawTextLines,
  layoutText,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  wrapText,
} from './annotation-shared'
import { recordingContext, type Trace } from './test-support'
import { MAX_ANNOTATION_TEXT } from '../types'

const STYLE = { fontSize: 14, bold: false, italic: false }
/** 7px a character, as the recording context measures. */
const measure = (value: string): number => value.length * 7

describe('annotation text layout', () => {
  it('keeps its own newlines, blank lines included', () => {
    expect(wrapText('one\n\ntwo', 1000, measure, 10)).toEqual(['one', '', 'two'])
  })

  it('wraps between words to fit the width', () => {
    // 70px: ten characters a line.
    expect(wrapText('the quick brown fox jumps', 70, measure, 10)).toEqual(['the quick', 'brown fox', 'jumps'])
  })

  it('breaks a word too long for a line', () => {
    expect(wrapText('abcdefghijklmnopqrstuvwxyz', 70, measure, 10)).toEqual(['abcdefghij', 'klmnopqrst', 'uvwxyz'])
  })

  it('ends the last line kept with an ellipsis past the line limit', () => {
    const lines = wrapText('a\nb\nc\nd', 70, measure, 2)
    expect(lines).toEqual(['a', 'b…'])
  })

  it('measures with the canvas when it renders, and hit-tests from that', () => {
    const trace: Trace = []
    const ctx = recordingContext(trace)
    const measured = layoutText(ctx, 'hello world', STYLE, 1000, 5)
    expect(measured).toMatchObject({ lines: ['hello world'], width: 77, lineHeight: 18, height: 18 })
    expect(trace).toContainEqual(['=', 'font', annotationFont(STYLE)])
    // No canvas: the size it was rendered at.
    expect(layoutText(null, 'hello world', STYLE, 1000, 5)).toBe(measured)
    // Never rendered: an estimate.
    expect(layoutText(null, 'never drawn', STYLE, 1000, 5).width).toBeGreaterThan(0)
  })

  it('draws each line a line height lower, aligned in its box', () => {
    const trace: Trace = []
    const ctx = recordingContext(trace)
    const layout = layoutText(ctx, 'ab\ncd', STYLE, 1000, 5)
    for (const [align, x] of [['left', 10], ['center', 60], ['right', 110]] as const) {
      trace.length = 0
      drawTextLines(ctx, layout, 10, 20, 100, align, '#123456')
      expect(trace).toContainEqual(['=', 'textAlign', align])
      expect(trace).toContainEqual(['=', 'fillStyle', '#123456'])
      expect(trace.filter((call) => call[0] === 'fillText')).toEqual([['fillText', 'ab', x, 29], ['fillText', 'cd', x, 47]])
    }
  })

  it('fonts carry weight and slant', () => {
    expect(annotationFont({ fontSize: 20, bold: true, italic: true })).toMatch(/^italic 700 20px /)
    expect(annotationFont({ fontSize: 12, bold: false, italic: false })).toMatch(/^400 12px /)
  })

  it('caps text at the stored limit', () => {
    expect(capText('x'.repeat(MAX_ANNOTATION_TEXT + 50))).toHaveLength(MAX_ANNOTATION_TEXT)
    expect(capText('short')).toBe('short')
  })

  it('applies a style patch, clamping the font size', () => {
    const drawing = { text: '', textColor: '#fff', fontSize: 14, bold: false, italic: false, fillColor: '#000', fillOpacity: 0.1 }
    applyAnnotationPatch(drawing, { textColor: '#f00', bold: true, italic: true, fillColor: '#0f0', fillOpacity: 3 })
    expect(drawing).toMatchObject({ textColor: '#f00', bold: true, italic: true, fillColor: '#0f0', fillOpacity: 1 })
    applyAnnotationPatch(drawing, { fontSize: 500 })
    expect(drawing.fontSize).toBe(MAX_FONT_SIZE)
    applyAnnotationPatch(drawing, { fontSize: 1 })
    expect(drawing.fontSize).toBe(MIN_FONT_SIZE)
  })
})
