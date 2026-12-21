import { describe, expect, it } from 'vitest'
import { THEMES } from '../../chart/themes'
import { columnWidths, drawTables, tableOrigin } from '../table-render'
import { TEXT_PX, textFont } from '../text-size'
import type { IndicatorTableCell } from '../types'
import { candlesToColumns, compileScript, runScript } from './engine'
import { validateResult } from './validate'
import { TABLE_CAPS } from './validate-shapes'

// table(): a table pinned to a place on the pane, and textSize on labels, boxes and markers.

function bars(closes: number[]) {
  return closes.map((c, i) => ({ time: i * 60_000, open: c, high: c + 1, low: c - 1, close: c, volume: 10 }))
}
const FIVE = candlesToColumns(bars([1, 2, 3, 4, 5]))
/** A script run, then checked as the page checks it. */
const result = (source: string) => validateResult(runScript(compileScript(source), {}, FIVE, {}), 5)

describe('table()', () => {
  it('keeps a table with its position, colours, size and cells', () => {
    const { shapes } = result(`
      table({
        position: 'bottom_left', bg: '#111827', border: '#40516A', textColor: '#F1F5F9', textSize: 'small',
        rows: [
          [{ text: 'BACKTEST', span: 2, align: 'center' }],
          ['WIN RATE', { text: '60%', textColor: '#38BDF8', bg: '#243247', align: 'right' }],
          ['TRADES', 10],
        ],
      })
    `)
    expect(shapes?.tables).toEqual([{
      position: 'bottom_left', bg: '#111827', border: '#40516A', textColor: '#F1F5F9', textSize: 'small',
      rows: [
        [{ text: 'BACKTEST', span: 2, align: 'center' }],
        [{ text: 'WIN RATE', span: 1, align: 'left' }, { text: '60%', textColor: '#38BDF8', bg: '#243247', span: 1, align: 'right' }],
        [{ text: 'TRADES', span: 1, align: 'left' }, { text: '10', span: 1, align: 'left' }],
      ],
    }])
  })

  it('is enough output on its own, and defaults to the top right in the normal size', () => {
    const { shapes } = result("table({ rows: [['A', 'B']] })")
    expect(shapes?.tables?.[0]).toMatchObject({ position: 'top_right', textSize: 'normal' })
    expect(shapes?.markers).toEqual([])
  })

  it('leaves out what is not valid: a position, a colour, a size, an empty row', () => {
    const { shapes } = result("table({ position: 'somewhere', bg: 'not a colour', textSize: 'giant', rows: [[], [{ text: 'x', span: 99 }]] })")
    expect(shapes?.tables).toEqual([{ position: 'top_right', textSize: 'normal', rows: [[{ text: 'x', span: TABLE_CAPS.columns, align: 'left' }]] }])
  })

  it('needs rows, and refuses a table past its caps', () => {
    expect(() => result('table({})')).toThrow(/rows/)
    expect(() => result(`table({ rows: Array.from({ length: ${TABLE_CAPS.rows + 1} }, () => ['x']) })`)).toThrow(/at most/)
    expect(() => result(`table({ rows: [Array.from({ length: ${TABLE_CAPS.columns + 1} }, () => 'x')] })`)).toThrow(/at most/)
    expect(() => result('for (let i = 0; i < 10; i++) table({ rows: [["x"]] })')).toThrow(/at most 9 tables/)
  })

  it('does not stop a script from using `table` as a name of its own', () => {
    const { outputs } = result('const table = close.map((c) => c * 2)\nplot(table)')
    expect(Array.from(outputs[0]!.values)).toEqual([2, 4, 6, 8, 10])
  })
})

describe('textSize', () => {
  it('is kept on labels, boxes and markers, with a box’s text alignment', () => {
    const { shapes } = result(`
      label(1, 2, 'BOS', { textSize: 'tiny' })
      box(0, 1, 2, 3, { text: 'ZONE', textSize: 'large', textAlign: 'right', textValign: 'middle' })
      marker(3, { text: 'A+', textSize: 'huge' })
      plotshape([true, false, false, false, false], { text: 'L', textSize: 'small' })
    `)
    expect(shapes?.labels[0]).toMatchObject({ text: 'BOS', textSize: 'tiny' })
    expect(shapes?.boxes[0]).toMatchObject({ text: 'ZONE', textSize: 'large', textAlign: 'right', textValign: 'middle' })
    expect(shapes?.markers.map((m) => m.textSize)).toEqual(['huge', 'small'])
  })

  it('leaves the size unset when it is normal or not one of the sizes, so old scripts draw as they did', () => {
    const { shapes } = result("label(1, 2, 'a', { textSize: 'normal' }); label(1, 2, 'b', { textSize: 40 }); box(0, 1, 2, 3, { text: 'c', textAlign: 'up' })")
    expect(shapes?.labels.map((l) => 'textSize' in l)).toEqual([false, false])
    expect(shapes?.boxes[0]).not.toHaveProperty('textAlign')
  })

  it('draws normal at the size shapes always had', () => {
    expect(TEXT_PX.normal).toBe(10)
    expect(textFont(undefined)).toBe(textFont('normal'))
    expect(textFont('huge')).toMatch(/^17px /)
  })
})

describe('drawing a table', () => {
  const cell = (text: string, span = 1): IndicatorTableCell => ({ text, span, align: 'left' })
  const measure = (text: string): number => text.length * 10

  it('makes each column as wide as its widest cell, widening the last one a spanning cell crosses', () => {
    expect(columnWidths([[cell('ab'), cell('abcd')], [cell('abcdef'), cell('a')]], measure)).toEqual([72, 52])
    expect(columnWidths([[cell('a much longer header', 2)], [cell('a'), cell('b')]], measure)).toEqual([22, 190])
  })

  it('pins a table to its place, 8px in from the pane’s edges', () => {
    const area = { left: 0, top: 100, width: 800, height: 400 }
    expect(tableOrigin('top_left', 200, 100, area)).toEqual({ x: 8, y: 108 })
    expect(tableOrigin('top_right', 200, 100, area)).toEqual({ x: 592, y: 108 })
    expect(tableOrigin('middle_center', 200, 100, area)).toEqual({ x: 300, y: 250 })
    expect(tableOrigin('bottom_right', 200, 100, area)).toEqual({ x: 592, y: 392 })
    // On the price chart, a table at the bottom left sits above the CandL logo.
    expect(tableOrigin('bottom_left', 200, 100, { ...area, logo: true })).toEqual({ x: 8, y: 346 })
    expect(tableOrigin('bottom_right', 200, 100, { ...area, logo: true })).toEqual({ x: 592, y: 392 })
  })

  it('fills its cells inside the pane and writes their text', () => {
    const fills: string[] = []
    const texts: string[] = []
    const state: Record<string | symbol, unknown> = {}
    const ctx = new Proxy(state, {
      get: (target, key) => {
        if (key === 'fillRect') return (x: number, y: number, w: number, h: number) => { fills.push(`${String(target.fillStyle)} ${x} ${y} ${w} ${h}`) }
        if (key === 'fillText') return (text: string) => { texts.push(text) }
        if (key === 'measureText') return (text: string) => ({ width: text.length * 6 })
        return key in target ? target[key] : () => undefined
      },
      set: (target, key, value) => { target[key] = value; return true },
    }) as unknown as CanvasRenderingContext2D
    drawTables(ctx, [{ position: 'top_left', bg: '#111827', textSize: 'normal', rows: [[cell('WIN RATE'), cell('60%')]] }], { left: 0, top: 50, width: 800, height: 400 }, THEMES.dark)
    expect(texts).toEqual(['WIN RATE', '60%'])
    expect(fills).toEqual(['#111827 8 58 60 18', '#111827 68 58 30 18'])
  })
})
