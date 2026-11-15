import { describe, expect, it } from 'vitest'
import { accessibleName, autoNumber, copyName, isAutoName, nextDrawingName, numberDrawings, toolLabel } from './drawing-names'
import type { Drawing, DrawingKind } from './types'

const named = (kind: DrawingKind, name?: string): Drawing => ({ id: `${kind}-${name ?? 'none'}-${Math.random()}`, kind, ...(name === undefined ? {} : { name }) }) as unknown as Drawing

describe('drawing names', () => {
  it('names a drawing after its tool and a number', () => {
    expect(toolLabel('trend-line')).toBe('Trend Line')
    expect(nextDrawingName([], 'trend-line')).toBe('Trend Line 1')
    expect(nextDrawingName([], 'horizontal-line')).toBe('Horizontal Line 1')
  })

  it('the next number is one past the highest the tool has on the chart, and each tool counts its own', () => {
    const drawings = [named('trend-line', 'Trend Line 1'), named('trend-line', 'Trend Line 2'), named('horizontal-line', 'Horizontal Line 7')]
    expect(nextDrawingName(drawings, 'trend-line')).toBe('Trend Line 3')
    expect(nextDrawingName(drawings, 'horizontal-line')).toBe('Horizontal Line 8')
    expect(nextDrawingName(drawings, 'rectangle')).toBe('Rectangle 1')
  })

  it('never reuses a number that is on the chart, even with gaps; a number that went with its drawing is free again', () => {
    expect(nextDrawingName([named('trend-line', 'Trend Line 1'), named('trend-line', 'Trend Line 3')], 'trend-line')).toBe('Trend Line 4')
    expect(nextDrawingName([named('trend-line', 'Trend Line 1'), named('trend-line', 'Trend Line 2')], 'trend-line')).toBe('Trend Line 3')
  })

  it('a name of the user’s own is not a number: it neither counts nor is replaced', () => {
    const drawings = [named('trend-line', 'Support'), named('trend-line', 'Trend Line 12 x'), named('trend-line', 'Trend Line 0'), named('trend-line', 'trend line 9'), named('ray', 'Trend Line 5')]
    expect(nextDrawingName(drawings, 'trend-line')).toBe('Trend Line 1')
    expect(autoNumber('Trend Line 12', 'trend-line')).toBe(12)
    expect(autoNumber('Trend Line 12', 'ray')).toBeNull()
    expect(autoNumber('Trend Line', 'trend-line')).toBeNull()
    expect(autoNumber('Trend Line 007', 'trend-line')).toBeNull()
    expect(autoNumber(undefined, 'trend-line')).toBeNull()
    expect(isAutoName(named('trend-line', 'Trend Line 4'))).toBe(true)
    expect(isAutoName(named('trend-line', 'Support'))).toBe(false)
    expect(isAutoName(named('trend-line'))).toBe(false)
  })

  it('numbering existing drawings goes in the order they were made, after any numbers already there', () => {
    const drawings = [named('trend-line'), named('horizontal-line'), named('trend-line'), named('trend-line', 'Resistance'), named('trend-line'), named('horizontal-line')]
    expect(numberDrawings(drawings)).toBe(true)
    expect(drawings.map((drawing) => drawing.name)).toEqual(['Trend Line 1', 'Horizontal Line 1', 'Trend Line 2', 'Resistance', 'Trend Line 3', 'Horizontal Line 2'])
    // Done: nothing left to name.
    expect(numberDrawings(drawings)).toBe(false)
  })

  it('numbering existing drawings continues past numbers some already carry, and names a blank name', () => {
    const drawings = [named('trend-line', 'Trend Line 5'), named('trend-line'), named('trend-line', '  ')]
    expect(numberDrawings(drawings)).toBe(true)
    expect(drawings.map((drawing) => drawing.name)).toEqual(['Trend Line 5', 'Trend Line 6', 'Trend Line 7'])
  })

  it('a screen reader hears a numbered drawing by its tool’s name, and a drawing named by hand by that name', () => {
    expect(accessibleName(named('trend-line', 'Trend Line 4'))).toBe('Trend Line')
    expect(accessibleName(named('trend-line'))).toBe('Trend Line')
    expect(accessibleName(named('trend-line', '  '))).toBe('Trend Line')
    expect(accessibleName(named('trend-line', 'Support'))).toBe('Support')
    // A number that belongs to another tool is a name of its own.
    expect(accessibleName(named('ray', 'Trend Line 4'))).toBe('Trend Line 4')
  })

  it('a copy takes the next number, unless the drawing was renamed by hand: then the copy keeps that name', () => {
    const drawings = [named('trend-line', 'Trend Line 1'), named('trend-line', 'Trend Line 2'), named('trend-line', 'Support')]
    expect(copyName(drawings[0], drawings)).toBe('Trend Line 3')
    expect(copyName(drawings[2], drawings)).toBe('Support')
    expect(copyName(named('trend-line'), drawings)).toBe('Trend Line 3')
    // From another chart: numbered afresh here.
    expect(copyName(named('trend-line', 'Trend Line 9'), [])).toBe('Trend Line 1')
  })
})
