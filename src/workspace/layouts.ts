/**
 * The ways a workspace lays its charts out: candl.live's 42 arrangements for one
 * to eight charts, with candl.live's ids.
 *
 * Ids: `1`; `Nh` N side by side, `Nv` N stacked; `4` two by two, `6` three by two,
 * `6c` two by three, `8` four by two, `8c` two by four; `a-b` (and `a-b-c`) rows of
 * a charts, then b …, `3` being `1-2`; `3s`, `4s` … one large chart on the left with
 * the rest stacked beside it, `3r`, `4s-l` … the large one on the right; `2-2-l`,
 * `2-3-r` … two tall charts beside a stack.
 *
 * A layout is a grid: column and row weights, and each chart's cell in it. The
 * charts take the cells in reading order (across the top row first), so chart 1 is
 * always the top left one and switching layouts moves no chart to another slot.
 */
export const LAYOUT_IDS = [
  '1',
  '2h', '2v',
  '3h', '3v', '3s', '3r', '2-1', '3',
  '4', '4v', '4h', '4s', '4s-l', '1-3', '3-1', '2-2-l', '2-2-r', '2-2',
  '1-4', '5h', '5v', '5s', '5s-l', '2-3', '3-2', '4-1', '2-3-l', '2-3-r',
  '6', '6h', '6v', '6c', '2-4', '4-2',
  '4-3', '7h', '7s',
  '8', '8c', '8h', '8v',
] as const

export type LayoutId = typeof LAYOUT_IDS[number]

/** One chart's place in the grid: track lines counted from 1. */
export interface LayoutCell {
  col: number
  row: number
  colSpan: number
  rowSpan: number
}

export interface LayoutSpec {
  id: LayoutId
  /** Its name in English ("Two by two"); the menu says `layoutName…` words over it. */
  label: string
  /** The weight of each column track, and of each row track. */
  cols: readonly number[]
  rows: readonly number[]
  /** The charts' cells, in reading order. */
  cells: readonly LayoutCell[]
}

interface Shape {
  cols: readonly number[]
  rows: readonly number[]
  cells: readonly LayoutCell[]
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))
const lcm = (a: number, b: number): number => (a / gcd(a, b)) * b
const ones = (count: number): number[] => Array.from({ length: count }, () => 1)

/** Rows of charts, `counts[i]` across in row i (rows of unequal counts share a column grid fine enough for both). */
function bands(counts: readonly number[], rowWeights: readonly number[] = ones(counts.length)): Shape {
  const columns = counts.reduce(lcm, 1)
  const cells: LayoutCell[] = []
  counts.forEach((count, row) => {
    const span = columns / count
    for (let index = 0; index < count; index += 1) cells.push({ col: 1 + index * span, row: row + 1, colSpan: span, rowSpan: 1 })
  })
  return { cols: ones(columns), rows: rowWeights, cells }
}

/** One large chart on one side, `stack` more stacked on the other. */
function side(stack: number, large: 'left' | 'right'): Shape {
  const cells: LayoutCell[] = [{ col: large === 'left' ? 1 : 2, row: 1, colSpan: 1, rowSpan: stack }]
  for (let row = 1; row <= stack; row += 1) cells.push({ col: large === 'left' ? 2 : 1, row, colSpan: 1, rowSpan: 1 })
  return { cols: [1, 1], rows: ones(stack), cells }
}

/** Two tall charts, and a column of `stack` more (a little wider, its charts being shorter) on `stackSide`. */
function tall(stack: number, stackSide: 'left' | 'right'): Shape {
  const cells: LayoutCell[] = []
  const tallAt = stackSide === 'right' ? [1, 2] : [2, 3]
  const stackAt = stackSide === 'right' ? 3 : 1
  for (const col of tallAt) cells.push({ col, row: 1, colSpan: 1, rowSpan: stack })
  for (let row = 1; row <= stack; row += 1) cells.push({ col: stackAt, row, colSpan: 1, rowSpan: 1 })
  return { cols: stackSide === 'right' ? [2, 2, 3] : [3, 2, 2], rows: ones(stack), cells }
}

const byReadingOrder = (a: LayoutCell, b: LayoutCell): number => a.row - b.row || a.col - b.col

/** The id, its name, its shape, and (for the icon only) a lighter shape when the real one has too many thin charts to draw. */
const DEFINITIONS: ReadonlyArray<readonly [LayoutId, string, Shape, Shape?]> = [
  ['1', 'Single chart', bands([1])],
  ['2h', 'Two side by side', bands([2])],
  ['2v', 'Two stacked', bands([1, 1])],
  ['3h', 'Three side by side', bands([3])],
  ['3v', 'Three stacked', bands([1, 1, 1])],
  ['3s', 'Large left, two on the right', side(2, 'left')],
  ['3r', 'Large right, two on the left', side(2, 'right')],
  ['2-1', 'Two over one', bands([2, 1])],
  ['3', 'One over two', bands([1, 2])],
  ['4', 'Two by two', bands([2, 2])],
  ['4v', 'Four stacked', bands([1, 1, 1, 1])],
  ['4h', 'Four side by side', bands([4])],
  ['4s', 'Large left, three on the right', side(3, 'left')],
  ['4s-l', 'Large right, three on the left', side(3, 'right')],
  ['1-3', 'One over three', bands([1, 3])],
  ['3-1', 'Three over one', bands([3, 1])],
  ['2-2-l', 'Two tall, two stacked on the right', tall(2, 'right')],
  ['2-2-r', 'Two tall, two stacked on the left', tall(2, 'left')],
  ['2-2', 'Two over two stacked', bands([2, 1, 1], [2, 1, 1])],
  ['1-4', 'One over four', bands([1, 4])],
  ['5h', 'Five side by side', bands([5])],
  ['5v', 'Five stacked', bands(ones(5))],
  ['5s', 'Large left, four on the right', side(4, 'left')],
  ['5s-l', 'Large right, four on the left', side(4, 'right')],
  ['2-3', 'Two over three', bands([2, 3])],
  ['3-2', 'Three over two', bands([3, 2])],
  ['4-1', 'Four over one', bands([4, 1])],
  ['2-3-l', 'Two tall, three stacked on the right', tall(3, 'right')],
  ['2-3-r', 'Two tall, three stacked on the left', tall(3, 'left')],
  ['6', 'Three by two', bands([3, 3])],
  ['6h', 'Six side by side', bands([6]), bands([5])],
  ['6v', 'Six stacked', bands(ones(6)), bands(ones(5))],
  ['6c', 'Two by three', bands([2, 2, 2])],
  ['2-4', 'Two over four', bands([2, 4])],
  ['4-2', 'Four over two', bands([4, 2])],
  ['4-3', 'Four over three', bands([4, 3])],
  ['7h', 'Seven side by side', bands([7]), bands([5])],
  ['7s', 'Large left, six on the right', side(6, 'left'), side(5, 'left')],
  ['8', 'Four by two', bands([4, 4])],
  ['8c', 'Two by four', bands([2, 2, 2, 2])],
  ['8h', 'Eight side by side', bands([8]), bands([5])],
  ['8v', 'Eight stacked', bands(ones(8)), bands(ones(5))],
]

function specOf(id: LayoutId, label: string, shape: Shape): LayoutSpec {
  return { id, label, cols: shape.cols, rows: shape.rows, cells: [...shape.cells].sort(byReadingOrder) }
}

/** Every layout, in the menu's order: by how many charts, fewest first. */
export const LAYOUTS: readonly LayoutSpec[] = DEFINITIONS.map(([id, label, shape]) => specOf(id, label, shape))

const SPEC_OF = new Map<string, LayoutSpec>(LAYOUTS.map((spec) => [spec.id, spec]))
const ICON_SPEC_OF = new Map<string, LayoutSpec>(DEFINITIONS.map(([id, label, shape, icon]) => [id, specOf(id, label, icon ?? shape)]))

export function isLayoutId(value: unknown): value is LayoutId {
  return typeof value === 'string' && SPEC_OF.has(value)
}

export function layoutSpec(id: LayoutId): LayoutSpec {
  return SPEC_OF.get(id)!
}

/** How many charts a layout holds. */
export const chartCount = (id: LayoutId): number => layoutSpec(id).cells.length

/** The word key a layout's name goes by in setLocale: `layoutName` and its id, `-` written `_` (layoutName2_1). */
export const layoutWord = (id: LayoutId): string => `layoutName${id.replace(/-/g, '_')}`

// ----- the grid --------------------------------------------------------------------

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/** Where each track starts along `length`, `gap` between tracks, and where the last one ends (plus a gap). */
export function trackStarts(weights: readonly number[], length: number, gap: number): number[] {
  const free = Math.max(0, length - gap * (weights.length - 1))
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1
  const starts: number[] = []
  let at = 0
  for (const weight of weights) {
    starts.push(at)
    at += (free * weight) / total + gap
  }
  starts.push(at)
  return starts
}

/** A layout's track weights, or `sizes` in their place where they fit it (as many, all above zero). */
export function weightsOf(id: LayoutId, sizes?: { cols?: readonly number[]; rows?: readonly number[] } | null): { cols: readonly number[]; rows: readonly number[] } {
  const spec = layoutSpec(id)
  const fits = (given: readonly number[] | undefined, base: readonly number[]): readonly number[] =>
    Array.isArray(given) && given.length === base.length && given.every((value) => typeof value === 'number' && Number.isFinite(value) && value > 0) ? given : base
  return { cols: fits(sizes?.cols, spec.cols), rows: fits(sizes?.rows, spec.rows) }
}

/** Where each chart sits in a box `width` × `height`, with `gap` between charts, the tracks weighted as given. */
export function layoutBoxes(id: LayoutId, width: number, height: number, gap: number, weights = weightsOf(id)): Rect[] {
  const xs = trackStarts(weights.cols, width, gap)
  const ys = trackStarts(weights.rows, height, gap)
  return layoutSpec(id).cells.map((cell) => ({
    x: xs[cell.col - 1]!,
    y: ys[cell.row - 1]!,
    width: xs[cell.col - 1 + cell.colSpan]! - gap - xs[cell.col - 1]!,
    height: ys[cell.row - 1 + cell.rowSpan]! - gap - ys[cell.row - 1]!,
  }))
}

/** A line between two tracks that can be dragged: `axis` 'col' moves left and right. */
export interface Divider {
  axis: 'col' | 'row'
  /** The line after track `index` (0-based): between tracks index and index + 1. */
  index: number
  /** Its box in the grid, the gap's width across. */
  rect: Rect
}

/**
 * The lines between charts: for each pair of neighbouring tracks, the stretches
 * where a chart ends on one side and another starts on the other (none where a
 * chart spans across the line).
 */
export function dividersOf(id: LayoutId, width: number, height: number, gap: number, weights = weightsOf(id)): Divider[] {
  const spec = layoutSpec(id)
  const xs = trackStarts(weights.cols, width, gap)
  const ys = trackStarts(weights.rows, height, gap)
  const out: Divider[] = []
  const across = (axis: 'col' | 'row'): void => {
    const lines = axis === 'col' ? spec.cols.length : spec.rows.length
    const along = axis === 'col' ? spec.rows.length : spec.cols.length
    const starts = axis === 'col' ? xs : ys
    const other = axis === 'col' ? ys : xs
    for (let line = 1; line < lines; line += 1) {
      // Each track along the line (a row for a column line): open where no chart spans across.
      let from: number | null = null
      for (let at = 1; at <= along + 1; at += 1) {
        const open = at <= along && !spec.cells.some((cell) => axis === 'col'
          ? cell.col <= line && cell.col + cell.colSpan > line + 1 && cell.row <= at && cell.row + cell.rowSpan > at
          : cell.row <= line && cell.row + cell.rowSpan > line + 1 && cell.col <= at && cell.col + cell.colSpan > at)
        if (open && from === null) from = at
        if (!open && from !== null) {
          const start = other[from - 1]!
          const end = other[at - 1]! - gap
          const position = starts[line]! - gap
          out.push({ axis, index: line - 1, rect: axis === 'col'
            ? { x: position, y: start, width: gap, height: end - start }
            : { x: start, y: position, width: end - start, height: gap } })
          from = null
        }
      }
    }
  }
  across('col')
  across('row')
  return out
}

/** The least a track is kept at while a line is dragged (px). */
export const MIN_TRACK = 80

/**
 * The track weights after the line after track `index` moved by `delta` px, in a
 * grid `length` px long with `gap` between tracks: the two tracks beside it share
 * their room differently (neither below `min` px, or half their room), the others
 * keep theirs. Weights come back in px.
 */
export function resizeTracks(weights: readonly number[], index: number, delta: number, length: number, gap: number, min = MIN_TRACK): number[] {
  const starts = trackStarts(weights, length, gap)
  const sizes = weights.map((_, at) => starts[at + 1]! - gap - starts[at]!)
  if (index < 0 || index >= sizes.length - 1) return sizes
  const pair = sizes[index]! + sizes[index + 1]!
  const least = Math.min(min, pair / 2)
  const first = Math.max(least, Math.min(pair - least, sizes[index]! + delta))
  sizes[index] = first
  sizes[index + 1] = pair - first
  return sizes
}

// ----- the icons ---------------------------------------------------------------------

const round = (value: number): number => Math.round(value * 100) / 100

/** Where a layout's tile is drawn in the 24 × 24 icon grid, and the gap between its charts. */
interface TileBox { x: number; y: number; width: number; height: number; gap: number; radius: number }
/** The layout menu's tiles: 18 × 15. */
const MENU_TILE: TileBox = { x: 3, y: 4.5, width: 18, height: 15, gap: 1.3, radius: 1.6 }
/** The top bar's button: the size of the icons beside it (14 × 12), on half pixels. */
const BAR_TILE: TileBox = { x: 5.5, y: 6.5, width: 14, height: 12, gap: 2, radius: 1.5 }

/** The layout's tile as SVG: a rounded outline for each chart, in the 24 × 24 grid; `bar` for the top bar's smaller one. */
export function layoutIcon(id: LayoutId, bar = false): string {
  const box = bar ? BAR_TILE : MENU_TILE
  const spec = ICON_SPEC_OF.get(id) ?? layoutSpec(id)
  // In the bar's smaller box a layout cut into many tracks has room for a narrower gap only.
  const gap = bar ? Math.min(box.gap, (0.45 * box.width) / Math.max(1, spec.cols.length - 1), (0.45 * box.height) / Math.max(1, spec.rows.length - 1)) : box.gap
  const xs = trackStarts(spec.cols, box.width, gap)
  const ys = trackStarts(spec.rows, box.height, gap)
  const rects = spec.cells.map((cell) => {
    const width = xs[cell.col - 1 + cell.colSpan]! - gap - xs[cell.col - 1]!
    const height = ys[cell.row - 1 + cell.rowSpan]! - gap - ys[cell.row - 1]!
    const smallest = Math.min(width, height)
    const radius = smallest >= 6 ? box.radius : smallest >= 3 ? 1.3 : 0.9
    return `<rect x="${round(box.x + xs[cell.col - 1]!)}" y="${round(box.y + ys[cell.row - 1]!)}" width="${round(width)}" height="${round(height)}" rx="${radius}"/>`
  }).join('')
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">${rects}</svg>`
}

// ----- phones ------------------------------------------------------------------------

/** Below this width the workspace is laid out as on a phone (candl.live's narrow breakpoint). */
export const PHONE_BELOW = 720
/** The layouts a phone offers: one chart, two or three stacked. */
export const PHONE_LAYOUTS: readonly LayoutId[] = ['1', '2v', '3v']

/** How a layout shows on a phone: its first three charts at most, stacked (side by side when the box is wider than tall). */
export function phoneLayout(id: LayoutId, sideways: boolean): LayoutId {
  const count = Math.min(3, chartCount(id))
  return count === 1 ? '1' : sideways ? (count === 2 ? '2h' : '3h') : (count === 2 ? '2v' : '3v')
}
