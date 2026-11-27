import { describe, expect, it } from 'vitest'
import { clampBar, drawingBarButtons, firstPlace, nextFontSize, nextStyle, nextWidth, withPart, type BarState } from './bar-model'
import { ENGLISH } from './words-drawings'

const line: BarState = {
  line: { color: '#2962ff', width: 1, style: 'solid', parts: ['color', 'width', 'style'] },
  toggles: [],
  locked: false,
}

describe('the bar over a selected drawing', () => {
  it('is the grip, the line colour, width and style, then settings, lock, delete and more, for a line', () => {
    const buttons = drawingBarButtons(line, ENGLISH)
    expect(buttons.map((button) => button.action)).toEqual(['move', 'line', 'width', 'style', 'settings', 'lock', 'delete', 'more'])
    expect(buttons.find((button) => button.action === 'width')?.label).toBe('1 px')
    expect(buttons.find((button) => button.action === 'style')?.label).toBe('Solid')
    expect(buttons.find((button) => button.action === 'line')?.colour).toBe('#2962ff')
    expect(buttons.find((button) => button.action === 'lock')).toMatchObject({ label: 'Lock', pressed: false })
  })

  it('adds the fill and the text colour and size where the tool has them, and its switches before settings', () => {
    const state: BarState = {
      ...line,
      fill: { color: 'rgba(41, 98, 255, 0.2)' },
      text: { color: '#ffffff', size: 14, parts: ['color', 'size'] },
      toggles: [{ id: 'middle', label: 'Middle line', on: true }],
      locked: true,
    }
    const buttons = drawingBarButtons(state, ENGLISH)
    expect(buttons.map((button) => button.action)).toEqual(['move', 'line', 'fill', 'text', 'font-size', 'width', 'style', 'toggle-middle', 'settings', 'lock', 'delete', 'more'])
    expect(buttons.find((button) => button.action === 'font-size')?.label).toBe('14px')
    expect(buttons.find((button) => button.action === 'toggle-middle')).toMatchObject({ label: 'Middle line', pressed: true })
    expect(buttons.find((button) => button.action === 'lock')).toMatchObject({ label: 'Unlock', pressed: true })
  })

  it('shows only the line parts the tool lets the bar change', () => {
    const buttons = drawingBarButtons({ ...line, line: { ...line.line!, parts: ['color'] } }, ENGLISH)
    expect(buttons.map((button) => button.action)).toEqual(['move', 'line', 'settings', 'lock', 'delete', 'more'])
  })

  it('takes the page\'s words', () => {
    const buttons = drawingBarButtons(line, { ...ENGLISH, floatWidth: '{width} Pkt', floatSolid: 'Durchgezogen', floatDelete: 'Löschen' })
    expect(buttons.map((button) => button.label)).toEqual(expect.arrayContaining(['1 Pkt', 'Durchgezogen', 'Löschen']))
  })

  it('steps the width 1 to 4 and round, the style solid, dashed, dotted, and the font size up the list', () => {
    expect([1, 2, 3, 4].map(nextWidth)).toEqual([2, 3, 4, 1])
    expect(['solid', 'dashed', 'dotted'].map(nextStyle)).toEqual(['dashed', 'dotted', 'solid'])
    expect(nextFontSize(14, [10, 12, 14, 16])).toBe(16)
    expect(nextFontSize(16, [10, 12, 14, 16])).toBe(10)
  })

  it('keeps the bar in the chart, clear of the drawing sidebar where there is room', () => {
    const box = { width: 1000, height: 600 }
    const size = { width: 400, height: 40 }
    expect(firstPlace(size, box)).toEqual({ x: 300, y: 16 })
    expect(clampBar(0, -50, size, box)).toEqual({ x: 56, y: 8 })
    expect(clampBar(2000, 2000, size, box)).toEqual({ x: 592, y: 552 })
    // A phone: no room beside the sidebar, so 8 px from the edge.
    expect(clampBar(0, 0, size, { width: 420, height: 600 }).x).toBe(8)
  })
})

describe('the drawing settings dialog\'s controls, as setDrawingStyle values', () => {
  const lineValue = { color: '#2962ff', width: 1, style: 'solid', opacity: 1 }

  it('changes one part of a line, a fill or a text style', () => {
    expect(withPart('line', undefined, lineValue, 'width', '3')).toEqual({ ...lineValue, width: 3 })
    expect(withPart('line', undefined, lineValue, 'style', 'dashed')).toEqual({ ...lineValue, style: 'dashed' })
    expect(withPart('line', undefined, lineValue, 'color', 'hsl(0 100% 65%)')).toEqual({ ...lineValue, color: 'hsl(0 100% 65%)' })
    expect(withPart('line', undefined, lineValue, 'opacity', 0.5)).toEqual({ ...lineValue, opacity: 0.5 })
    expect(withPart('fill', undefined, { on: false, color: '#000' }, 'on', true)).toEqual({ on: true, color: '#000' })
    expect(withPart('textStyle', undefined, { color: '#fff', size: 14, bold: false, italic: false }, 'bold', true)).toMatchObject({ bold: true })
  })

  it('refuses a width that isn\'t a number', () => {
    expect(withPart('line', undefined, lineValue, 'width', '')).toBeUndefined()
    expect(withPart('line', undefined, lineValue, 'width', 'wide')).toBeUndefined()
  })

  it('reads a checkbox, a number and a choice by its own type', () => {
    expect(withPart('checkbox', undefined, false, 'value', true)).toBe(true)
    expect(withPart('number', undefined, 1, 'value', '2.5')).toBe(2.5)
    expect(withPart('number', undefined, 1, 'value', ' ')).toBeUndefined()
    expect(withPart('select', [{ value: 'left' }, { value: 'right' }], 'left', 'value', 'right')).toBe('right')
    expect(withPart('select', [{ value: 1 }, { value: 2 }], 1, 'value', '2')).toBe(2)
    expect(withPart('select', [{ value: 'left' }], 'left', 'value', 'nowhere')).toBeUndefined()
  })

  it('changes one level of a list, and one choice of a checklist', () => {
    const levels = [{ on: true, value: 0.5, color: '#fff' }, { on: true, value: 0.618, color: '#000' }]
    expect(withPart('levels', undefined, levels, 'level-1-on', false)).toEqual([levels[0], { ...levels[1], on: false }])
    expect(withPart('levels', undefined, levels, 'level-0-value', '0.25')).toEqual([{ ...levels[0], value: 0.25 }, levels[1]])
    expect(withPart('levels', undefined, levels, 'level-3-on', true)).toBeUndefined()
    expect(withPart('checklist', undefined, ['a'], 'option-b', true)).toEqual(['a', 'b'])
    expect(withPart('checklist', undefined, ['a', 'b'], 'option-a', false)).toEqual(['b'])
  })
})
