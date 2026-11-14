import type { PaneSide } from '../indicators/runtime'

/**
 * How a chart's height is shared: indicator panes above the price chart, the
 * price chart, and panes below it, top to bottom. Each pane has its own
 * height; the price chart takes what's left (never less than a minimum, so
 * panes are scaled down for the layout when they'd squeeze it, without
 * changing their saved heights).
 */

export const DEFAULT_PANE_HEIGHT = 120
/** The least a pane can be dragged down to. */
export const MIN_PANE_HEIGHT = 40
/** A collapsed pane: room for its legend row only. */
export const COLLAPSED_PANE_HEIGHT = 28
/** The id the price chart goes by among the panes. */
export const MAIN = 'main'

export interface LayoutPane {
  id: string
  side: PaneSide
}

export interface PaneSlot {
  id: string
  side: PaneSide
  top: number
  height: number
}

export interface PaneLayout {
  mainTop: number
  mainHeight: number
  /** Top to bottom. */
  slots: PaneSlot[]
}

/** A region of the chart: a pane, or the price chart (id MAIN). */
export interface Region {
  id: string
  top: number
  height: number
}

/** The least height the price chart keeps while panes share the rest. */
export function mainMinimum(contentHeight: number): number {
  return Math.min(220, contentHeight * 0.55)
}

/**
 * Where everything goes in `contentHeight`. `panes` are in their list order
 * (each side keeps it); `maximized` is MAIN (the price chart takes it all), a
 * pane's id (that pane does), or null. A `collapsed` pane is a strip for its
 * legend (its own height is kept for when it opens again).
 */
export function layoutPanes(contentHeight: number, panes: readonly LayoutPane[], heights: ReadonlyMap<string, number>, maximized: string | null = null, collapsed: ReadonlySet<string> = new Set()): PaneLayout {
  const content = Math.max(0, contentHeight)
  if (panes.length === 0 || maximized === MAIN) return { mainTop: 0, mainHeight: content, slots: [] }
  const alone = maximized !== null ? panes.find((pane) => pane.id === maximized) : undefined
  if (alone) return { mainTop: 0, mainHeight: 0, slots: [{ id: alone.id, side: alone.side, top: 0, height: content }] }
  const ordered = [...panes.filter((pane) => pane.side === 'above'), ...panes.filter((pane) => pane.side === 'below')]
  const wanted = ordered.map((pane) => collapsed.has(pane.id) ? COLLAPSED_PANE_HEIGHT : Math.max(MIN_PANE_HEIGHT, heights.get(pane.id) ?? DEFAULT_PANE_HEIGHT))
  const total = wanted.reduce((sum, height) => sum + height, 0)
  const room = Math.max(0, content - mainMinimum(content))
  const scale = total > room ? room / total : 1
  const mainHeight = content - total * scale
  const slots: PaneSlot[] = []
  let top = 0
  let mainTop = 0
  ordered.forEach((pane, index) => {
    // The price chart sits between the last pane above it and the first below.
    if (pane.side === 'below' && (index === 0 || ordered[index - 1].side === 'above')) {
      mainTop = top
      top += mainHeight
    }
    const height = wanted[index] * scale
    slots.push({ id: pane.id, side: pane.side, top, height })
    top += height
  })
  if (ordered.every((pane) => pane.side === 'above')) mainTop = top
  return { mainTop, mainHeight, slots }
}

/** Every region top to bottom, the price chart among them (none when one fills the chart). */
export function regionsOf(layout: PaneLayout): Region[] {
  if (layout.mainHeight <= 0 || layout.slots.length === 0) return []
  const above = layout.slots.filter((slot) => slot.side === 'above')
  const below = layout.slots.filter((slot) => slot.side === 'below')
  return [
    ...above.map(({ id, top, height }) => ({ id, top, height })),
    { id: MAIN, top: layout.mainTop, height: layout.mainHeight },
    ...below.map(({ id, top, height }) => ({ id, top, height })),
  ]
}

/** The lines between regions, top to bottom: each one's y and the regions either side. */
export function dividersOf(layout: PaneLayout): Array<{ y: number; upper: Region; lower: Region }> {
  const regions = regionsOf(layout)
  return regions.slice(1).map((lower, index) => ({ y: lower.top, upper: regions[index], lower }))
}

/**
 * The panes' heights after the line `divider` is dragged to `y`. Only the two
 * regions either side of it change: between two panes, they share their
 * height differently; beside the price chart, the pane changes and the price
 * chart gives or takes the difference. Every other pane keeps its height.
 * Heights come back for every pane, as laid out (so a scaled-down layout
 * doesn't jump when its first line is dragged).
 */
export function resizeAt(layout: PaneLayout, contentHeight: number, divider: number, y: number): Record<string, number> | null {
  const line = dividersOf(layout)[divider]
  if (!line) return null
  const heights: Record<string, number> = Object.fromEntries(layout.slots.map((slot) => [slot.id, slot.height]))
  const { upper, lower } = line
  if (upper.id !== MAIN && lower.id !== MAIN) {
    const total = upper.height + lower.height
    const least = Math.min(MIN_PANE_HEIGHT, total / 2)
    heights[upper.id] = clamp(y - upper.top, least, total - least)
    heights[lower.id] = total - heights[upper.id]
    return heights
  }
  const main = upper.id === MAIN ? upper : lower
  const pane = upper.id === MAIN ? lower : upper
  // The price chart gives up space only down to its minimum.
  const most = pane.height + Math.max(0, main.height - mainMinimum(contentHeight))
  const wanted = pane === lower ? lower.top + lower.height - y : y - upper.top
  heights[pane.id] = clamp(wanted, Math.min(MIN_PANE_HEIGHT, most), most)
  return heights
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

// ----- the panes' order, the price chart among them ------------------------

/** Panes and the price chart in screen order: [...above, MAIN, ...below]. */
export function sequenceOf(panes: readonly LayoutPane[]): string[] {
  return [...panes.filter((pane) => pane.side === 'above').map((pane) => pane.id), MAIN, ...panes.filter((pane) => pane.side === 'below').map((pane) => pane.id)]
}

/** `id` one place up (-1) or down (1), past a pane or the price chart. Null at either end. */
export function stepInSequence(sequence: readonly string[], id: string, step: -1 | 1): string[] | null {
  const at = sequence.indexOf(id)
  const to = at + step
  if (at < 0 || to < 0 || to >= sequence.length) return null
  const next = [...sequence]
  ;[next[at], next[to]] = [next[to], next[at]]
  return next
}

/** `id` moved to just before or after `target` (a pane, or MAIN). */
export function placeInSequence(sequence: readonly string[], id: string, target: string, where: 'before' | 'after'): string[] | null {
  if (id === target || !sequence.includes(id)) return null
  const rest = sequence.filter((entry) => entry !== id)
  const at = rest.indexOf(target)
  if (at < 0) return null
  rest.splice(where === 'before' ? at : at + 1, 0, id)
  return rest.join('\u0000') === sequence.join('\u0000') ? null : rest
}

/** `id` as the last pane above the price chart, or the first below it. */
export function moveToSide(sequence: readonly string[], id: string, side: PaneSide): string[] | null {
  return placeInSequence(sequence, id, MAIN, side === 'above' ? 'before' : 'after')
}

/**
 * A list of indicator instances rewritten to follow `sequence`: the panes fill
 * the panes' places in the list in sequence order, each on the side of the
 * price chart the sequence puts it; everything else keeps its place.
 */
export function applySequence<T extends { uid: string; paneSide?: PaneSide }>(instances: readonly T[], sequence: readonly string[], isPane: (instance: T) => boolean): T[] {
  const mainAt = sequence.indexOf(MAIN)
  const order = sequence.filter((id) => id !== MAIN)
  const byId = new Map(instances.map((instance) => [instance.uid, instance]))
  const queue = order.filter((id) => byId.has(id) && isPane(byId.get(id) as T))
  return instances.map((instance) => {
    if (!isPane(instance)) return instance
    const id = queue.shift()
    if (id === undefined) return instance
    const next = { ...(byId.get(id) as T) }
    if (sequence.indexOf(id) < mainAt) next.paneSide = 'above'
    else delete next.paneSide
    return next
  })
}

// ----- saved sizes -----------------------------------------------------------

/** Saved pane sizes as each pane's height (px). Earlier saves kept one height
 *  for every pane together (`zone`, default 120 per pane) and each pane's share
 *  of it (`heights` as weights); those convert to the same heights. */
export function savedPaneHeights(stored: unknown): Record<string, number> {
  if (!stored || typeof stored !== 'object') return {}
  const record = stored as { v?: unknown; zone?: unknown; heights?: unknown }
  const entries = record.heights && typeof record.heights === 'object'
    ? Object.entries(record.heights).filter((entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] > 0)
    : []
  if (record.v === 2) return Object.fromEntries(entries)
  if (entries.length === 0) return {}
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0)
  const zone = typeof record.zone === 'number' && Number.isFinite(record.zone) ? record.zone : entries.length * DEFAULT_PANE_HEIGHT
  return Object.fromEntries(entries.map(([uid, weight]) => [uid, Math.round((zone * weight) / total)]))
}

/** The panes saved collapsed. */
export function savedCollapsedPanes(stored: unknown): string[] {
  if (!stored || typeof stored !== 'object') return []
  const collapsed = (stored as { collapsed?: unknown }).collapsed
  return Array.isArray(collapsed) ? collapsed.filter((id): id is string => typeof id === 'string') : []
}

/** What's saved for a chart's pane sizes, and which panes are collapsed. */
export function paneHeightsToSave(heights: Readonly<Record<string, number>>, collapsed: readonly string[] = []): { v: 2; heights: Record<string, number>; collapsed?: string[] } {
  return collapsed.length > 0 ? { v: 2, heights: { ...heights }, collapsed: [...collapsed] } : { v: 2, heights: { ...heights } }
}
