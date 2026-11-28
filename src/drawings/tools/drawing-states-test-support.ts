// For the drawing audits' tests: a drawing's settings rows, part by part: each
// part with the values to try, and the selected drawing with everything on,
// every value changed, or every switch off, each written as the settings
// dialog writes it (readRow, one part changed, writeRow).
import { settingsFor } from '../drawing-settings'
import {
  type ColorValue, type FillValue, LINE_END_OPTIONS, LINE_STYLE_OPTIONS, type LineValue, readRow, type RowValue,
  TEXT_H_OPTIONS, TEXT_V_OPTIONS, type TextStyleValue, valueRows, type ValueRow, writeRow,
} from './settings-kit'
import type { LevelSetting } from './types'
import type { Drawing } from '../types'

export type Change = (value: RowValue) => RowValue

export interface Probe {
  name: string
  row: ValueRow<Drawing>
  /** A part that shows or hides something (a line's on/off, a level, wrap), not a value. */
  switch: boolean
  /** The row's value with this part changed; each later one is tried when the one before doesn't show. */
  changes: Change[]
}

const COLOURS = ['#ff00ff', '#00c853']
const otherColour = (colour: unknown) => (String(colour).toLowerCase() === COLOURS[0] ? COLOURS[1] : COLOURS[0])
const otherOf = <V>(options: readonly V[], current: unknown) => options.find((option) => option !== current) ?? options[0]
const valuesOf = <V>(options: ReadonlyArray<{ value: V }>) => options.map((option) => option.value)

/** One part of a record row (a line's colour, a fill's opacity…), changed by `next`. */
function part<V extends object>(key: keyof V & string, next: (current: unknown) => unknown): Change {
  return (value) => ({ ...(value as V), [key]: next((value as unknown as Record<string, unknown>)[key]) }) as unknown as RowValue
}

/** Every part `row` edits, each with the values to try. */
export function probesOf(row: ValueRow<Drawing>, value: RowValue): Probe[] {
  const label = row.label
  const probe = (name: string, ...changes: Change[]): Probe => ({ name: `${label} › ${name}`, row, switch: false, changes })
  const toggle = (name: string, ...changes: Change[]): Probe => ({ ...probe(name, ...changes), switch: true })
  const opacity = (current: unknown) => (Number(current) > 0.5 ? 0.25 : 0.9)
  const flip = (current: unknown) => current !== true
  switch (row.type) {
    case 'line': {
      const line = value as LineValue
      const probes = [
        probe('colour', part<LineValue>('color', otherColour)),
        probe('width', part<LineValue>('width', (width) => (Number(width) <= 2 ? 4 : 1))),
        probe('style', part<LineValue>('style', (style) => otherOf(valuesOf(LINE_STYLE_OPTIONS), style))),
      ]
      if (line.opacity !== undefined) probes.push(probe('opacity', part<LineValue>('opacity', opacity)))
      if (line.on !== undefined) probes.push(toggle('on/off', part<LineValue>('on', flip)))
      if (line.left !== undefined) probes.push(probe('left end', part<LineValue>('left', (end) => otherOf(valuesOf(LINE_END_OPTIONS), end))))
      if (line.right !== undefined) probes.push(probe('right end', part<LineValue>('right', (end) => otherOf(valuesOf(LINE_END_OPTIONS), end))))
      return probes
    }
    case 'fill': {
      const probes = [probe('colour', part<FillValue>('color', otherColour)), probe('opacity', part<FillValue>('opacity', (current) => (Number(current) > 0.5 ? 0.15 : 0.8)))]
      if ((value as FillValue).on !== undefined) probes.push(toggle('on/off', part<FillValue>('on', flip)))
      return probes
    }
    case 'color': {
      const colour = value as ColorValue
      const probes = [probe('colour', part<ColorValue>('color', otherColour))]
      if (colour.opacity !== undefined) probes.push(probe('opacity', part<ColorValue>('opacity', opacity)))
      if (colour.on !== undefined) probes.push(toggle('on/off', part<ColorValue>('on', flip)))
      return probes
    }
    case 'checkbox':
      return [toggle('on/off', (current) => current !== true)]
    case 'select':
      return [probe('choice', ...valuesOf(row.options).filter((option) => option !== value).map((option) => () => option as RowValue))]
    case 'number': {
      const step = row.step ?? 1
      const clamp = (number: number) => Math.max(row.min ?? -Infinity, Math.min(row.max ?? Infinity, number))
      const changes: Change[] = [(current) => clamp(Number(current) + step * 5), (current) => clamp(Number(current) - step * 5)]
      if (row.max !== undefined) changes.push(() => row.max as number)
      if (row.min !== undefined) changes.push(() => row.min as number)
      return [probe('value', ...changes)]
    }
    case 'text':
      return [probe('text', (current) => (current === 'Audit ABC' ? 'Other XYZ' : 'Audit ABC'))]
    case 'textStyle': {
      const text = value as TextStyleValue
      const probes = [
        probe('colour', part<TextStyleValue>('color', otherColour)),
        probe('size', part<TextStyleValue>('size', (size) => (Number(size) <= 20 ? Number(size) + 8 : Number(size) - 6))),
        probe('bold', part<TextStyleValue>('bold', flip)),
        probe('italic', part<TextStyleValue>('italic', flip)),
      ]
      if (text.vertical !== undefined) probes.push(probe('vertical alignment', part<TextStyleValue>('vertical', (at) => otherOf(valuesOf(TEXT_V_OPTIONS), at))))
      if (text.horizontal !== undefined) probes.push(probe('horizontal alignment', part<TextStyleValue>('horizontal', (at) => otherOf(valuesOf(TEXT_H_OPTIONS), at))))
      if (text.wrap !== undefined) probes.push(toggle('wrap', part<TextStyleValue>('wrap', flip)))
      if (text.wrapWidth !== undefined) probes.push(probe('wrap width', part<TextStyleValue>('wrapWidth', (width) => (Number(width) > 100 ? 60 : 300))))
      return probes
    }
    case 'levels': {
      const levels = value as LevelSetting[]
      // The level nearest 0.5 first, inside the drawing (0 is often a ray of
      // no length; a table's extras, 4.236 say, can sit off the chart), then outwards.
      const order = levels.map((_, index) => index).sort((a, b) => Math.abs(levels[a].value - 0.5) - Math.abs(levels[b].value - 0.5))
      const each = (key: keyof LevelSetting, next: (current: unknown) => unknown): Change[] => order.map((at) => (current) =>
        (current as LevelSetting[]).map((level, index) => (index === at ? { ...level, [key]: next(level[key]) } : level)))
      const probes = [toggle('a level on/off', ...each('on', flip)), probe('a level’s colour', ...each('color', otherColour))]
      if (row.editableValues !== false) probes.push(probe('a level’s value', ...each('value', (current) => Number(current) + 0.137)))
      if (row.width) probes.push(probe('a level’s width', ...each('width', (width) => (Number(width ?? 1) <= 2 ? 4 : 1))))
      if (row.style) probes.push(probe('a level’s style', ...each('style', (style) => otherOf(valuesOf(LINE_STYLE_OPTIONS), style ?? 'solid'))))
      return probes
    }
    case 'checklist': {
      const toggle = (option: string): Change => (current) => {
        const chosen = new Set(current as string[])
        if (chosen.has(option)) chosen.delete(option)
        else chosen.add(option)
        return valuesOf(row.options).filter((value) => chosen.has(value)) as RowValue
      }
      return [probe('choices', ...valuesOf(row.options).map((option) => toggle(String(option))))]
    }
    default:
      return []
  }
}

/** The row's value with everything on (its switch, every level, every choice, some text), or null when it is. */
export function allOn(row: ValueRow<Drawing>, value: RowValue): RowValue | null {
  switch (row.type) {
    case 'levels':
      return (value as LevelSetting[]).map((level) => ({ ...level, on: true }))
    case 'line': case 'fill': case 'color':
      return (value as { on?: boolean }).on === false ? { ...(value as object), on: true } as RowValue : null
    case 'checkbox':
      return value === true ? null : true
    case 'checklist':
      return valuesOf(row.options) as RowValue
    case 'text':
      return value === '' ? 'Audit text' : null
    default:
      return null
  }
}

/** The row's value with every switch off (its on/off, every level, wrap, every choice), or null when it has none on. */
export function allOff(row: ValueRow<Drawing>, value: RowValue): RowValue | null {
  switch (row.type) {
    case 'levels':
      return (value as LevelSetting[]).some((level) => level.on) ? (value as LevelSetting[]).map((level) => ({ ...level, on: false })) : null
    case 'line': case 'fill': case 'color':
      return (value as { on?: boolean }).on === true ? { ...(value as object), on: false } as RowValue : null
    case 'checkbox':
      return value === true ? false : null
    case 'checklist':
      return (value as unknown[]).length > 0 ? [] : null
    case 'textStyle':
      return (value as TextStyleValue).wrap === true ? { ...(value as TextStyleValue), wrap: false } : null
    default:
      return null
  }
}

/** A layer as these need it: its selected drawing, and a way to edit it as the dialog does. */
export interface Editable {
  getSelected(): Drawing | null
  updateSelectedWith(change: (drawing: Drawing) => void): void
}

/** Writes `value` to `row` on the selected drawing, as the settings dialog does. */
export function writeSelected(layer: Editable, row: ValueRow<Drawing>, value: RowValue): void {
  layer.updateSelectedWith((drawing) => { writeRow(drawing, row, value) })
}

/** The selected drawing's rows (read again after each write: a select can turn a drawing into another variant). */
function eachRow(layer: Editable, visit: (row: ValueRow<Drawing>, value: RowValue) => void): void {
  for (let index = 0; ; index += 1) {
    const drawing = layer.getSelected()
    if (!drawing) return
    const rows = valueRows(settingsFor(drawing))
    if (index >= rows.length) return
    visit(rows[index], readRow(drawing, rows[index]))
  }
}

/** Everything on: every switch, level and checkbox, all of a checklist, some text. */
export function turnEverythingOn(layer: Editable): void {
  eachRow(layer, (row, value) => {
    const on = allOn(row, value)
    if (on !== null) writeSelected(layer, row, on)
  })
}

/** Everything on, then every value changed: each part's first change, row by row (switches left on). */
export function changeEverything(layer: Editable): void {
  turnEverythingOn(layer)
  eachRow(layer, (row) => {
    for (const probe of probesOf(row, readRow(layer.getSelected()!, row))) {
      if (!probe.switch) writeSelected(layer, row, probe.changes[0](readRow(layer.getSelected()!, row)))
    }
  })
}

/** Every switch off: on/offs, checkboxes, levels, wrap, checklists. */
export function turnEverythingOff(layer: Editable): void {
  eachRow(layer, (row, value) => {
    const off = allOff(row, value)
    if (off !== null) writeSelected(layer, row, off)
  })
}
