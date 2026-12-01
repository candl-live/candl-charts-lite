/**
 * The layout menu's view of the layouts (its own chunk with the menus): the rows
 * by how many charts, and the room a crowded layout needs, as on candl.live.
 */
import { LAYOUT_IDS, layoutSpec, type LayoutId, type LayoutSpec } from './layouts'

/** The layouts for each number of charts (the menu's rows), fewest first. */
export function layoutsByCount(ids: readonly LayoutId[] = LAYOUT_IDS): Array<{ count: number; layouts: LayoutSpec[] }> {
  const groups = new Map<number, LayoutSpec[]>()
  for (const id of ids) {
    const spec = layoutSpec(id)
    groups.set(spec.cells.length, [...(groups.get(spec.cells.length) ?? []), spec])
  }
  return [...groups].sort((a, b) => a[0] - b[0]).map(([count, layouts]) => ({ count, layouts }))
}

// ----- room ------------------------------------------------------------------------

/** A chart is at least this wide and this tall to be of use. */
const CHART_MIN = { width: 250, height: 150 }
/** The room the biggest layouts want however they are cut: eight charts are four by two or two by four. */
const BIG_ROOM = { width: 1000, height: 600 }
/** From this many charts on, a layout needs room. */
const CROWDED = 7

/**
 * The room a crowded layout (seven or eight charts) needs to keep each chart
 * usable: 1,000 × 600 px, more for a layout with more charts in a line (250 px
 * across and 150 px down for each). Null for a layout with room anywhere.
 */
export function layoutRoom(id: LayoutId): { width: number; height: number } | null {
  const spec = layoutSpec(id)
  if (spec.cells.length < CROWDED) return null
  let across = 1
  let down = 1
  spec.rows.forEach((_, row) => {
    across = Math.max(across, spec.cells.filter((cell) => cell.row <= row + 1 && row + 1 < cell.row + cell.rowSpan).length)
  })
  spec.cols.forEach((_, col) => {
    down = Math.max(down, spec.cells.filter((cell) => cell.col <= col + 1 && col + 1 < cell.col + cell.colSpan).length)
  })
  return { width: Math.max(BIG_ROOM.width, CHART_MIN.width * across), height: Math.max(BIG_ROOM.height, CHART_MIN.height * down) }
}

/** Whether a box of this size has room for the layout. */
export function layoutFits(id: LayoutId, width: number, height: number): boolean {
  const room = layoutRoom(id)
  return room === null || (width >= room.width && height >= room.height)
}

