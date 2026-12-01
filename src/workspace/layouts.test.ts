import { describe, expect, it } from 'vitest'
import { chartCount, dividersOf, isLayoutId, layoutBoxes, layoutIcon, LAYOUT_IDS, LAYOUTS, layoutWord, phoneLayout, resizeTracks, trackStarts, weightsOf, type LayoutId } from './layouts'
import { layoutFits, layoutRoom, layoutsByCount } from './room'

const GAP = 5

describe('the layouts', () => {
  it("are candl.live's 42, one to eight charts, each cell inside its grid and none overlapping", () => {
    expect(LAYOUT_IDS).toHaveLength(42)
    expect(layoutsByCount().map(({ count, layouts }) => [count, layouts.length])).toEqual([[1, 1], [2, 2], [3, 6], [4, 10], [5, 10], [6, 6], [7, 3], [8, 4]])
    for (const spec of LAYOUTS) {
      const taken = new Set<string>()
      for (const cell of spec.cells) {
        expect(cell.col + cell.colSpan - 1).toBeLessThanOrEqual(spec.cols.length)
        expect(cell.row + cell.rowSpan - 1).toBeLessThanOrEqual(spec.rows.length)
        for (let col = cell.col; col < cell.col + cell.colSpan; col += 1) {
          for (let row = cell.row; row < cell.row + cell.rowSpan; row += 1) {
            expect(taken.has(`${col}:${row}`), `${spec.id} overlaps at ${col}:${row}`).toBe(false)
            taken.add(`${col}:${row}`)
          }
        }
      }
      // Every track position is covered: the charts fill the grid.
      expect(taken.size, spec.id).toBe(spec.cols.length * spec.rows.length)
    }
  })

  it('take their cells in reading order, so chart 1 is always the top left', () => {
    for (const spec of LAYOUTS) {
      const order = spec.cells.map((cell) => cell.row * 100 + cell.col)
      expect(order, spec.id).toEqual([...order].sort((a, b) => a - b))
      expect(spec.cells[0]).toMatchObject({ col: 1, row: 1 })
    }
  })

  it('tell their ids apart from anything else, and name a word for each', () => {
    expect(isLayoutId('2-2-l')).toBe(true)
    expect(isLayoutId('9')).toBe(false)
    expect(isLayoutId(4)).toBe(false)
    expect(layoutWord('2-2-l')).toBe('layoutName2_2_l')
    expect(layoutWord('4')).toMatch(/^layout[A-Z]/)
  })
})

describe('the geometry', () => {
  it('splits a box into the tracks by weight, with the gap between', () => {
    expect(trackStarts([1, 1], 205, GAP)).toEqual([0, 105, 210])
    expect(trackStarts([2, 1], 305, GAP)).toEqual([0, 205, 310])
  })

  it('places two side by side, two stacked and a two by two grid exactly', () => {
    expect(layoutBoxes('2h', 1005, 600, GAP)).toEqual([{ x: 0, y: 0, width: 500, height: 600 }, { x: 505, y: 0, width: 500, height: 600 }])
    expect(layoutBoxes('2v', 800, 605, GAP)).toEqual([{ x: 0, y: 0, width: 800, height: 300 }, { x: 0, y: 305, width: 800, height: 300 }])
    expect(layoutBoxes('4', 1005, 605, GAP).map((box) => [box.x, box.y, box.width, box.height])).toEqual([[0, 0, 500, 300], [505, 0, 500, 300], [0, 305, 500, 300], [505, 305, 500, 300]])
  })

  it('gives a large chart beside a stack its whole height', () => {
    const [large, top, bottom] = layoutBoxes('3s', 1005, 605, GAP)
    expect(large).toEqual({ x: 0, y: 0, width: 500, height: 605 })
    expect(top).toEqual({ x: 505, y: 0, width: 500, height: 300 })
    expect(bottom).toEqual({ x: 505, y: 305, width: 500, height: 300 })
  })

  it('every layout fills its box: the charts and gaps add up to the whole area', () => {
    for (const id of LAYOUT_IDS) {
      const boxes = layoutBoxes(id, 1200, 800, 0)
      const area = boxes.reduce((sum, box) => sum + box.width * box.height, 0)
      expect(Math.round(area), id).toBe(1200 * 800)
      expect(boxes, id).toHaveLength(chartCount(id))
    }
  })

  it('takes dragged sizes only where they fit the layout', () => {
    expect(weightsOf('2h', { cols: [3, 1], rows: [1] })).toEqual({ cols: [3, 1], rows: [1] })
    expect(weightsOf('2h', { cols: [3, 1, 1], rows: [1] }).cols).toEqual([1, 1])
    expect(weightsOf('2h', { cols: [0, 1], rows: [1] }).cols).toEqual([1, 1])
    expect(layoutBoxes('2h', 1005, 100, GAP, weightsOf('2h', { cols: [3, 1], rows: [1] })).map((box) => box.width)).toEqual([750, 250])
  })
})

describe('the dividers', () => {
  it('lie in the gap between charts, one per line', () => {
    expect(dividersOf('2h', 1005, 600, GAP)).toEqual([{ axis: 'col', index: 0, rect: { x: 500, y: 0, width: 5, height: 600 } }])
    expect(dividersOf('2v', 800, 605, GAP)).toEqual([{ axis: 'row', index: 0, rect: { x: 0, y: 300, width: 800, height: 5 } }])
  })

  it('a two by two grid has its cross: a full line down and a full line across', () => {
    const lines = dividersOf('4', 1005, 605, GAP)
    expect(lines.map((line) => [line.axis, line.index, line.rect])).toEqual([
      ['col', 0, { x: 500, y: 0, width: 5, height: 605 }],
      ['row', 0, { x: 0, y: 300, width: 1005, height: 5 }],
    ])
  })

  it('stop where a chart spans across the line', () => {
    // Large left, two on the right: the line across runs only beside the stack.
    const across = dividersOf('3s', 1005, 605, GAP).filter((line) => line.axis === 'row')
    expect(across).toEqual([{ axis: 'row', index: 0, rect: { x: 505, y: 300, width: 500, height: 5 } }])
    // One over two (rows of 1 then 2, on a grid of two columns): the line down only in the bottom row.
    const down = dividersOf('3', 1005, 605, GAP).filter((line) => line.axis === 'col')
    expect(down).toEqual([{ axis: 'col', index: 0, rect: { x: 500, y: 305, width: 5, height: 300 } }])
  })

  it('a single chart has none; every layout of several has at least one', () => {
    expect(dividersOf('1', 800, 600, GAP)).toEqual([])
    for (const id of LAYOUT_IDS.filter((entry) => entry !== '1')) expect(dividersOf(id, 1600, 900, GAP).length, id).toBeGreaterThan(0)
  })
})

describe('resizing by a divider', () => {
  it('moves room between the two tracks beside the line only', () => {
    expect(resizeTracks([1, 1], 0, 100, 1005, GAP)).toEqual([600, 400])
    const three = resizeTracks([1, 1, 1], 1, -50, 1010, GAP)
    expect(three[0]).toBeCloseTo(1000 / 3, 6)
    expect(three[1]).toBeCloseTo(1000 / 3 - 50, 6)
    expect(three[2]).toBeCloseTo(1000 / 3 + 50, 6)
  })

  it('keeps each track at least 80 px, or half the pair when they are smaller', () => {
    expect(resizeTracks([1, 1], 0, 10_000, 1005, GAP)).toEqual([920, 80])
    expect(resizeTracks([1, 1], 0, -10_000, 1005, GAP)).toEqual([80, 920])
    expect(resizeTracks([1, 1], 0, 50, 105, GAP)).toEqual([50, 50])
  })

  it('leaves the tracks as they were for a line that is not there', () => {
    expect(resizeTracks([1, 1], 1, 50, 1005, GAP)).toEqual([500, 500])
    expect(resizeTracks([1, 1], -1, 50, 1005, GAP)).toEqual([500, 500])
  })

  it('gives weights the geometry reads back as the dragged sizes', () => {
    const cols = resizeTracks([1, 1], 0, 120, 1005, GAP)
    expect(layoutBoxes('2h', 1005, 400, GAP, { cols, rows: [1] }).map((box) => box.width)).toEqual([620, 380])
  })
})

describe('room and phones', () => {
  it('seven and eight charts need room, as on candl.live; fewer fit anywhere', () => {
    expect(layoutRoom('6')).toBeNull()
    expect(layoutRoom('8')).toEqual({ width: 1000, height: 600 })
    expect(layoutRoom('8h')).toEqual({ width: 2000, height: 600 })
    expect(layoutRoom('8v')).toEqual({ width: 1000, height: 1200 })
    expect(layoutFits('8', 1200, 700)).toBe(true)
    expect(layoutFits('8', 900, 700)).toBe(false)
    expect(layoutFits('2h', 300, 200)).toBe(true)
  })

  it('a phone shows three charts at most, stacked, side by side when sideways', () => {
    const cases: Array<[LayoutId, boolean, LayoutId]> = [['1', false, '1'], ['2h', false, '2v'], ['4', false, '3v'], ['8', true, '3h'], ['2v', true, '2h']]
    for (const [id, sideways, shown] of cases) expect(phoneLayout(id, sideways)).toBe(shown)
  })

  it('draws each layout as a tile of outlines, one per chart', () => {
    expect(layoutIcon('4').match(/<rect/g)).toHaveLength(4)
    expect(layoutIcon('8h').match(/<rect/g)).toHaveLength(5)
    expect(layoutIcon('2h', true)).toContain('viewBox="0 0 24 24"')
  })
})
