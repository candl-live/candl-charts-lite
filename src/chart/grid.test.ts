import { describe, expect, it } from 'vitest'
import { GRID_DOT, GRID_STEP, drawGridColumns, drawGridRows } from './grid'
import { THEMES } from './themes'
import { parseRgba } from './contrast'

// The chart grid is drawn as rows of fine, crisp dots — one CSS pixel each, on
// whole pixels — at the opacity picked for each theme, on a near-black chart
// background (e2e/chart-grid.spec.ts checks the page around the canvas
// matches it).

/** A 2D context that records the grid's dots and the fill they're drawn in. */
function recorder() {
  const calls: string[] = []
  let fillStyle = ''
  const ctx = {
    save: () => calls.push('save'),
    restore: () => calls.push('restore'),
    beginPath: () => calls.push('beginPath'),
    rect: (x: number, y: number, width: number, height: number) => calls.push(`rect ${x} ${y} ${width} ${height}`),
    fill: () => calls.push(`fill ${fillStyle}`),
    set fillStyle(value: string) { fillStyle = value },
  }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls }
}

describe('the chart grid', () => {
  it('fills rows of one-pixel dots on whole pixels, the first half a step in', () => {
    const { ctx, calls } = recorder()
    drawGridRows(ctx, 'rgba(1, 2, 3, 0.07)', [10.4, 50.6], 0, 16)
    expect(calls).toEqual([
      'save', 'beginPath',
      `rect 3 10 ${GRID_DOT} ${GRID_DOT}`, `rect 9 10 ${GRID_DOT} ${GRID_DOT}`, `rect 15 10 ${GRID_DOT} ${GRID_DOT}`,
      `rect 3 51 ${GRID_DOT} ${GRID_DOT}`, `rect 9 51 ${GRID_DOT} ${GRID_DOT}`, `rect 15 51 ${GRID_DOT} ${GRID_DOT}`,
      'fill rgba(1, 2, 3, 0.07)',
      'restore',
    ])
  })

  it('fills columns the same way, top to bottom', () => {
    const { ctx, calls } = recorder()
    drawGridColumns(ctx, '#222', [99.5], 0, 10)
    expect(calls).toEqual(['save', 'beginPath', `rect 100 3 ${GRID_DOT} ${GRID_DOT}`, `rect 100 9 ${GRID_DOT} ${GRID_DOT}`, 'fill #222', 'restore'])
  })

  it('keeps the dots fine and crisp: one whole pixel, well apart', () => {
    expect(GRID_DOT).toBe(1)
    expect(GRID_STEP).toBeGreaterThanOrEqual(GRID_DOT * 4)
  })

  it('is white at 14% in the dark theme, and faint in the light one', () => {
    expect(parseRgba(THEMES.dark.grid)).toEqual([255, 255, 255, 0.14])
    expect(parseRgba(THEMES.light.grid)?.[3]).toBeLessThanOrEqual(0.08)
  })
})

describe('the chart background', () => {
  it('is #0F0F0F in the dark theme', () => {
    expect(THEMES.dark.bg).toBe('#0F0F0F')
  })
})
