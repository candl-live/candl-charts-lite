// What the bar over a selected drawing shows and how its buttons and the drawing settings
// dialog's controls turn into new setting values: kept apart from the page so it can be tested.

/** A row's value as the drawing tools' settings read it (a line, a fill, a text style, a list…). */
export type RowValue = unknown

/** What the bar knows of the selected drawing: its toolbar rows' values, and whether it's locked. */
export interface BarState {
  line?: { color: string; width: number; style: string; parts: readonly string[] }
  fill?: { color: string }
  text?: { color: string; size: number; parts: readonly string[] }
  toggles: ReadonlyArray<{ id: string; label: string; on: boolean }>
  locked: boolean
}

/** One of the bar's buttons, left to right. */
export interface BarButton {
  action: string
  /** Its name, for screen readers and its tooltip; text buttons show it too. */
  label: string
  /** An icon instead of a word (settings, lock, delete, more), or a colour box. */
  kind: 'grip' | 'colour' | 'text' | 'icon'
  pressed?: boolean
  /** A colour box's colour. */
  colour?: string
}

export interface BarWords {
  floatMove: string
  floatLineColour: string
  floatFillColour: string
  floatTextColour: string
  floatWidth: string
  floatSolid: string
  floatDashed: string
  floatDotted: string
  floatFontSize: string
  floatSettings: string
  floatLock: string
  floatUnlock: string
  floatDelete: string
  floatMore: string
}

export const styleName = (style: string, w: BarWords): string =>
  style === 'dashed' ? w.floatDashed : style === 'dotted' ? w.floatDotted : w.floatSolid

/** The bar for a drawing, candl.live's order: the grip, the colours, text, width, style, the tool's toggles, then settings, lock, delete and more. */
export function drawingBarButtons(state: BarState, w: BarWords): BarButton[] {
  const buttons: BarButton[] = [{ action: 'move', label: w.floatMove, kind: 'grip' }]
  const { line, fill, text } = state
  if (line?.parts.includes('color')) buttons.push({ action: 'line', label: w.floatLineColour, kind: 'colour', colour: line.color })
  if (fill) buttons.push({ action: 'fill', label: w.floatFillColour, kind: 'colour', colour: fill.color })
  if (text?.parts.includes('color')) buttons.push({ action: 'text', label: w.floatTextColour, kind: 'colour', colour: text.color })
  if (text?.parts.includes('size')) buttons.push({ action: 'font-size', label: w.floatFontSize.replace('{size}', String(text.size)), kind: 'text' })
  if (line?.parts.includes('width')) buttons.push({ action: 'width', label: w.floatWidth.replace('{width}', String(line.width)), kind: 'text' })
  if (line?.parts.includes('style')) buttons.push({ action: 'style', label: styleName(line.style, w), kind: 'text' })
  for (const toggle of state.toggles) buttons.push({ action: `toggle-${toggle.id}`, label: toggle.label, kind: 'text', pressed: toggle.on })
  buttons.push(
    { action: 'settings', label: w.floatSettings, kind: 'icon' },
    { action: 'lock', label: state.locked ? w.floatUnlock : w.floatLock, kind: 'icon', pressed: state.locked },
    { action: 'delete', label: w.floatDelete, kind: 'icon' },
    { action: 'more', label: w.floatMore, kind: 'icon' },
  )
  return buttons
}

const LINE_STYLES = ['solid', 'dashed', 'dotted'] as const

/** The width button: 1 → 2 → 3 → 4 → 1. */
export const nextWidth = (width: number): number => (width >= 4 ? 1 : Math.max(1, Math.round(width)) + 1)

/** The style button: solid → dashed → dotted → solid. */
export const nextStyle = (style: string): string => LINE_STYLES[(LINE_STYLES.indexOf(style as typeof LINE_STYLES[number]) + 1) % LINE_STYLES.length]

/** The font size button: the next size up, round to the smallest. */
export const nextFontSize = (size: number, sizes: readonly number[]): number => sizes.find((step) => step > size) ?? sizes[0]

/** Where the bar may sit in the chart's box: clear of the drawing sidebar (56 px) when that leaves room, 8 px from every edge. */
export function clampBar(x: number, y: number, size: { width: number; height: number }, box: { width: number; height: number }): { x: number; y: number } {
  const minX = size.width + 56 + 8 <= box.width ? 56 : 8
  const maxX = Math.max(minX, box.width - size.width - 8)
  const maxY = Math.max(8, box.height - size.height - 8)
  return { x: Math.max(minX, Math.min(x, maxX)), y: Math.max(8, Math.min(y, maxY)) }
}

/** Where the bar first shows: centred along the top of the chart's box, 16 px down. */
export const firstPlace = (size: { width: number }, box: { width: number }): { x: number; y: number } =>
  ({ x: Math.max(56, (box.width - size.width) / 2), y: 16 })

/**
 * A row's value with one part changed by a dialog control (`raw` is the control's value or checked
 * state): what setDrawingStyle is given for that row. Undefined when `raw` doesn't read.
 */
export function withPart(type: string, options: ReadonlyArray<{ value: string | number }> | undefined, value: RowValue, part: string, raw: unknown): RowValue | undefined {
  const text = String(raw)
  const number = Number(raw)
  const level = /^level-(\d+)-(on|value|color|width|style)$/.exec(part)
  if (level && Array.isArray(value)) {
    const levels = (value as Array<Record<string, unknown>>).map((entry) => ({ ...entry }))
    const target = levels[Number(level[1])]
    if (!target) return undefined
    const field = level[2]
    if (field === 'on') target.on = raw === true
    else if (field === 'color' || field === 'style') target[field] = text
    else if (!Number.isFinite(number) || text.trim() === '') return undefined
    else target[field] = number
    return levels
  }
  if (type === 'checklist' && Array.isArray(value)) {
    const option = part.replace(/^option-/, '')
    const chosen = new Set(value as string[])
    if (raw === true) chosen.add(option)
    else chosen.delete(option)
    return [...chosen]
  }
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    const next = { ...(value as Record<string, unknown>) }
    if (part === 'on' || part === 'bold' || part === 'italic' || part === 'wrap') next[part] = raw === true
    else if (part === 'width' || part === 'size' || part === 'opacity' || part === 'wrapWidth') {
      if (!Number.isFinite(number) || text.trim() === '') return undefined
      next[part] = number
    } else next[part] = raw
    return next
  }
  if (type === 'checkbox') return raw === true
  if (type === 'number') return text.trim() !== '' && Number.isFinite(number) ? number : undefined
  if (type === 'select') return options?.find((option) => String(option.value) === text)?.value
  return text
}
