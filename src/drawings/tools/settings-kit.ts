import type { Drawing, DrawingLineStyle, DrawingPoint, FibonacciLevel, LineEnd, TextHAlign, TextVAlign } from '../types'
import { isFilledDrawing, isFilledShapeDrawing } from '../types'
import { FONT_SIZES, MAX_FONT_SIZE, MIN_FONT_SIZE } from './annotation-shared'
import { cutUnits } from '../../core/text'
import { hasFibonacciLevels } from './fibonacci-shared'
import { isPoint } from './shared'
import type {
  CheckboxRow,
  ColorRow,
  CoordinatePoint,
  FillRow,
  LevelSetting,
  LineRow,
  SettingsCoordinates,
  SettingsField,
  SettingsOption,
  SettingsRow,
  TextStyleRow,
  ToolSettings,
} from './types'
import { isColor as isStrictColor } from '../../core/color'

// The settings rows' runtime (see ToolSettings in ./types): reading a row's
// value off a drawing, writing one back (clamped to the row's bounds), the
// template values a tool's rows make, the Coordinates tab's points, and the
// stand-in spec for tools that haven't declared one. Pure: no DOM, and no
// import of the tool registry, so tool modules can use the helpers below.

// ----- values ----------------------------------------------------------------

export interface LineValue {
  color: string
  width: number
  style: DrawingLineStyle
  opacity?: number
  /** The row's toggle, when it has one. */
  on?: boolean
  /** Its ends, when the row has them. */
  left?: LineEnd
  right?: LineEnd
}

export interface FillValue {
  color: string
  opacity: number
  on?: boolean
}

export interface ColorValue {
  color: string
  opacity?: number
  on?: boolean
}

export interface TextStyleValue {
  color: string
  size: number
  bold: boolean
  italic: boolean
  vertical?: TextVAlign
  horizontal?: TextHAlign
  wrap?: boolean
  wrapWidth?: number
}

/** A row's value, by row type: line, fill, color, textStyle → their objects;
 *  checkbox → boolean; select → an option's value; number → number; text →
 *  string; levels → LevelSetting[]; checklist → the chosen values. */
export type RowValue = LineValue | FillValue | ColorValue | TextStyleValue | LevelSetting[] | string[] | boolean | string | number

export type ValueRow<D> = Exclude<SettingsRow<D>, { type: 'group' }>

export const LINE_WIDTHS = [1, 2, 3, 4] as const
export const LINE_STYLE_OPTIONS: readonly SettingsOption<DrawingLineStyle>[] = [
  { value: 'solid', label: 'Solid' },
  { value: 'dashed', label: 'Dashed' },
  { value: 'dotted', label: 'Dotted' },
]
export const TEXT_V_OPTIONS: readonly SettingsOption<TextVAlign>[] = [
  { value: 'top', label: 'Top' },
  { value: 'middle', label: 'Middle' },
  { value: 'bottom', label: 'Bottom' },
]
export const TEXT_H_OPTIONS: readonly SettingsOption<TextHAlign>[] = [
  { value: 'left', label: 'Left' },
  { value: 'center', label: 'Center' },
  { value: 'right', label: 'Right' },
]
export const FONT_SIZE_OPTIONS: readonly number[] = FONT_SIZES
export const DEFAULT_TEXT_SIZE = 14
/** A wrapped text's width when none is set, px. */
export const DEFAULT_WRAP_WIDTH = 200
export const LINE_END_OPTIONS: readonly SettingsOption<LineEnd>[] = [
  { value: 'normal', label: 'Plain' },
  { value: 'arrow', label: 'Arrow' },
]
/** Most levels a table keeps. */
const MAX_LEVELS = 48

/** The Extend select (a trend line's, a box's), over extendLeft/extendRight. */
export const EXTEND_OPTIONS: readonly SettingsOption<string>[] = [
  { value: 'none', label: 'Don’t extend' },
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
  { value: 'both', label: 'Both' },
]

export function extendField<D extends { extendLeft?: boolean; extendRight?: boolean }>(): SettingsField<D, string> {
  return {
    get: (drawing) => drawing.extendLeft === true
      ? (drawing.extendRight === true ? 'both' : 'left')
      : (drawing.extendRight === true ? 'right' : 'none'),
    set: (drawing, value) => {
      drawing.extendLeft = value === 'left' || value === 'both'
      drawing.extendRight = value === 'right' || value === 'both'
    },
  }
}

/** The Text tab every line or shape with DrawingTextFields shares: its style
 *  (alignment included) and the text. `defaults` is where unset text sits. */
export function textTabRows<D extends {
  textAlignV?: TextVAlign
  textAlignH?: TextHAlign
}>(defaults: { vertical?: TextVAlign; horizontal?: TextHAlign } = {}): SettingsRow<D>[] {
  return [
    {
      type: 'textStyle',
      id: 'text-style',
      label: 'Text',
      vertical: { get: (drawing) => drawing.textAlignV, set: (drawing, value) => { drawing.textAlignV = value } },
      horizontal: { get: (drawing) => drawing.textAlignH, set: (drawing, value) => { drawing.textAlignH = value } },
      defaults,
    },
    { type: 'text', id: 'text', label: 'Text', placeholder: 'Add text' },
  ]
}

/** A field on any drawing, by name: for rows the stand-in spec builds over
 *  the whole Drawing union, where a key only some kinds have isn't typed. */
function looseField<V>(key: string): SettingsField<Drawing, V> {
  return {
    get: (drawing) => (drawing as unknown as Record<string, V | undefined>)[key],
    set: (drawing, value) => {
      (drawing as unknown as Record<string, V>)[key] = value
    },
  }
}

export function readField<D, V>(drawing: D, field: SettingsField<D, V>): V | undefined {
  if (typeof field === 'string') return (drawing as Record<string, unknown>)[field] as V | undefined
  return field.get(drawing)
}

export function writeField<D, V>(drawing: D, field: SettingsField<D, V>, value: V): void {
  if (typeof field === 'string') (drawing as Record<string, unknown>)[field] = value
  else field.set(drawing, value)
}

const OWN_LINE = {
  color: looseField<string>('lineColor'),
  width: looseField<number>('lineWidth'),
  style: looseField<DrawingLineStyle>('lineStyle'),
  opacity: looseField<number>('lineOpacity'),
}
const OWN_FILL = { color: looseField<string>('fillColor'), opacity: looseField<number>('fillOpacity') }
const OWN_TEXT = {
  color: looseField<string>('textColor'),
  size: looseField<number>('fontSize'),
  bold: looseField<boolean>('bold'),
  italic: looseField<boolean>('italic'),
}

/** The fields a row binds, its own or (absent) the drawing's standard ones. */
function lineFields<D>(row: LineRow<D>) {
  return (row.fields ?? OWN_LINE) as unknown as NonNullable<LineRow<D>['fields']>
}

function fillFields<D>(row: FillRow<D>) {
  return (row.fields ?? OWN_FILL) as unknown as NonNullable<FillRow<D>['fields']>
}

function textFields<D>(row: TextStyleRow<D>) {
  return (row.fields ?? OWN_TEXT) as unknown as NonNullable<TextStyleRow<D>['fields']>
}

const TEXT_FIELD = 'text'

/** A row's value as the drawing has it, defaults filled in. */
export function readRow<D extends Drawing>(drawing: D, row: ValueRow<D>): RowValue {
  switch (row.type) {
    case 'line': {
      const fields = lineFields(row)
      const value: LineValue = {
        color: readField(drawing, fields.color) ?? drawing.lineColor,
        width: readField(drawing, fields.width) ?? drawing.lineWidth,
        style: readField(drawing, fields.style) ?? drawing.lineStyle,
      }
      if (fields.opacity) value.opacity = readField(drawing, fields.opacity) ?? 1
      if (row.toggle) value.on = readField(drawing, row.toggle) === true
      if (row.ends) {
        value.left = readField(drawing, row.ends.left) ?? 'normal'
        value.right = readField(drawing, row.ends.right) ?? 'normal'
      }
      return value
    }
    case 'fill': {
      const fields = fillFields(row)
      const value: FillValue = {
        color: readField(drawing, fields.color) ?? drawing.lineColor,
        opacity: readField(drawing, fields.opacity) ?? 0.2,
      }
      if (row.toggle) value.on = readField(drawing, row.toggle) === true
      return value
    }
    case 'color': {
      const value: ColorValue = { color: readField(drawing, row.color) ?? drawing.lineColor }
      if (row.opacity) value.opacity = readField(drawing, row.opacity) ?? 1
      if (row.toggle) value.on = readField(drawing, row.toggle) === true
      return value
    }
    case 'checkbox':
      return readField(drawing, row.value) === true
    case 'select': {
      const value = readField(drawing, row.value)
      return row.options.find((option) => option.value === value)?.value ?? row.default ?? row.options[0]?.value ?? ''
    }
    case 'number': {
      const value = readField(drawing, row.value)
      return typeof value === 'number' && Number.isFinite(value) ? value : row.default ?? row.min ?? 0
    }
    case 'text':
      return readField(drawing, row.value ?? (TEXT_FIELD as SettingsField<D, string>)) ?? ''
    case 'textStyle': {
      const fields = textFields(row)
      const value: TextStyleValue = {
        color: readField(drawing, fields.color) ?? drawing.lineColor,
        size: readField(drawing, fields.size) ?? DEFAULT_TEXT_SIZE,
        bold: readField(drawing, fields.bold) === true,
        italic: readField(drawing, fields.italic) === true,
      }
      if (row.vertical) value.vertical = readField(drawing, row.vertical) ?? row.defaults?.vertical ?? 'top'
      if (row.horizontal) value.horizontal = readField(drawing, row.horizontal) ?? row.defaults?.horizontal ?? 'center'
      if (row.wrap) value.wrap = readField(drawing, row.wrap) === true
      if (row.wrapWidth) value.wrapWidth = readField(drawing, row.wrapWidth) ?? DEFAULT_WRAP_WIDTH
      return value
    }
    case 'levels': {
      const levels = readField(drawing, row.value)
      return Array.isArray(levels) ? levels.map((level) => ({ ...level })) : []
    }
    case 'checklist': {
      const value = readField(drawing, row.value)
      const chosen: unknown[] = Array.isArray(value) ? value : []
      return row.options.filter((option) => chosen.includes(option.value)).map((option) => option.value)
    }
  }
}

/**
 * Checks an untrusted value (a template's, a form's) against a row: the value
 * the row would write, clamped to its bounds, or undefined when it doesn't fit.
 */
export function validateRowValue<D>(row: ValueRow<D>, raw: unknown): RowValue | undefined {
  switch (row.type) {
    case 'line': {
      if (!isRecord(raw) || !isColor(raw.color) || !isFiniteNumber(raw.width) || !isLineStyle(raw.style)) return undefined
      const value: LineValue = { color: raw.color, width: clampWidth(raw.width), style: raw.style }
      if (lineFields(row).opacity && isFiniteNumber(raw.opacity)) value.opacity = clamp01(raw.opacity)
      if (row.toggle && typeof raw.on === 'boolean') value.on = raw.on
      if (row.ends && isLineEnd(raw.left)) value.left = raw.left
      if (row.ends && isLineEnd(raw.right)) value.right = raw.right
      return value
    }
    case 'fill': {
      if (!isRecord(raw) || !isColor(raw.color) || !isFiniteNumber(raw.opacity)) return undefined
      const value: FillValue = { color: raw.color, opacity: clamp01(raw.opacity) }
      if (row.toggle && typeof raw.on === 'boolean') value.on = raw.on
      return value
    }
    case 'color': {
      if (!isRecord(raw) || !isColor(raw.color)) return undefined
      const value: ColorValue = { color: raw.color }
      if (row.opacity && isFiniteNumber(raw.opacity)) value.opacity = clamp01(raw.opacity)
      if (row.toggle && typeof raw.on === 'boolean') value.on = raw.on
      return value
    }
    case 'checkbox':
      return typeof raw === 'boolean' ? raw : undefined
    case 'select':
      return row.options.find((option) => option.value === raw)?.value
    case 'number': {
      if (!isFiniteNumber(raw)) return undefined
      return Math.max(row.min ?? -Infinity, Math.min(row.max ?? Infinity, raw))
    }
    case 'text':
      return typeof raw === 'string' ? cutUnits(raw, MAX_TEXT) : undefined
    case 'textStyle': {
      if (!isRecord(raw) || !isColor(raw.color) || !isFiniteNumber(raw.size) || typeof raw.bold !== 'boolean' || typeof raw.italic !== 'boolean') return undefined
      const value: TextStyleValue = {
        color: raw.color,
        size: Math.max(MIN_FONT_SIZE, Math.min(MAX_FONT_SIZE, Math.round(raw.size))),
        bold: raw.bold,
        italic: raw.italic,
      }
      if (row.vertical && TEXT_V_OPTIONS.some((option) => option.value === raw.vertical)) value.vertical = raw.vertical as TextVAlign
      if (row.horizontal && TEXT_H_OPTIONS.some((option) => option.value === raw.horizontal)) value.horizontal = raw.horizontal as TextHAlign
      if (row.wrap && typeof raw.wrap === 'boolean') value.wrap = raw.wrap
      if (row.wrapWidth && isFiniteNumber(raw.wrapWidth)) value.wrapWidth = Math.max(40, Math.min(2000, Math.round(raw.wrapWidth)))
      return value
    }
    case 'levels': {
      if (!Array.isArray(raw) || raw.length > MAX_LEVELS) return undefined
      const levels: LevelSetting[] = []
      for (const entry of raw) {
        if (!isRecord(entry) || typeof entry.on !== 'boolean' || !isFiniteNumber(entry.value) || !isColor(entry.color)) return undefined
        const level: LevelSetting = { on: entry.on, value: entry.value, color: entry.color }
        if (row.width && isFiniteNumber(entry.width)) level.width = clampWidth(entry.width)
        if (row.style && isLineStyle(entry.style)) level.style = entry.style
        if (typeof entry.label === 'string') level.label = entry.label.slice(0, 32)
        levels.push(level)
      }
      return levels
    }
    case 'checklist': {
      if (!Array.isArray(raw)) return undefined
      return row.options.filter((option) => raw.includes(option.value)).map((option) => option.value)
    }
  }
}

/** Writes a row's value onto the drawing. The value is validated first; one
 *  that doesn't fit the row changes nothing (and returns false). */
export function writeRow<D extends Drawing>(drawing: D, row: ValueRow<D>, raw: unknown): boolean {
  const value = validateRowValue(row, raw)
  if (value === undefined) return false
  switch (row.type) {
    case 'line': {
      const line = value as LineValue
      const fields = lineFields(row)
      writeField(drawing, fields.color, line.color)
      writeField(drawing, fields.width, line.width)
      writeField(drawing, fields.style, line.style)
      if (fields.opacity && line.opacity !== undefined) writeField(drawing, fields.opacity, line.opacity)
      if (row.toggle && line.on !== undefined) writeField(drawing, row.toggle, line.on)
      if (row.ends && line.left) writeField(drawing, row.ends.left, line.left)
      if (row.ends && line.right) writeField(drawing, row.ends.right, line.right)
      return true
    }
    case 'fill': {
      const fill = value as FillValue
      const fields = fillFields(row)
      writeField(drawing, fields.color, fill.color)
      writeField(drawing, fields.opacity, fill.opacity)
      if (row.toggle && fill.on !== undefined) writeField(drawing, row.toggle, fill.on)
      return true
    }
    case 'color': {
      const color = value as ColorValue
      writeField(drawing, row.color, color.color)
      if (row.opacity && color.opacity !== undefined) writeField(drawing, row.opacity, color.opacity)
      if (row.toggle && color.on !== undefined) writeField(drawing, row.toggle, color.on)
      return true
    }
    case 'checkbox':
      writeField(drawing, row.value, value as boolean)
      return true
    case 'select':
      writeField(drawing, row.value, value as string | number)
      return true
    case 'number':
      writeField(drawing, row.value, value as number)
      return true
    case 'text':
      writeField(drawing, row.value ?? (TEXT_FIELD as SettingsField<D, string>), value as string)
      return true
    case 'textStyle': {
      const text = value as TextStyleValue
      const fields = textFields(row)
      writeField(drawing, fields.color, text.color)
      writeField(drawing, fields.size, text.size)
      writeField(drawing, fields.bold, text.bold)
      writeField(drawing, fields.italic, text.italic)
      if (row.vertical && text.vertical) writeField(drawing, row.vertical, text.vertical)
      if (row.horizontal && text.horizontal) writeField(drawing, row.horizontal, text.horizontal)
      if (row.wrap && text.wrap !== undefined) writeField(drawing, row.wrap, text.wrap)
      if (row.wrapWidth && text.wrapWidth !== undefined) writeField(drawing, row.wrapWidth, text.wrapWidth)
      return true
    }
    case 'levels':
      writeField(drawing, row.value, value as LevelSetting[])
      return true
    case 'checklist':
      writeField(drawing, row.value, value as string[])
      return true
  }
}

/** Every row of the Inputs, Style and Text tabs that holds a value. */
export function valueRows<D>(settings: ToolSettings<D>): ValueRow<D>[] {
  return [...(settings.inputs ?? []), ...settings.style, ...(settings.text ?? [])].filter((row): row is ValueRow<D> => row.type !== 'group')
}

/** The row with `id`, if the spec has one. */
export function findRow<D>(settings: ToolSettings<D>, id: string): ValueRow<D> | undefined {
  return valueRows(settings).find((row) => row.id === id)
}

// ----- templates ---------------------------------------------------------------

/** Rows a template carries: every value row but the text itself and rows
 *  marked `template: false`. */
function templateRows<D>(settings: ToolSettings<D>): ValueRow<D>[] {
  return valueRows(settings).filter((row) => row.type !== 'text' && row.template !== false)
}

/** The drawing's template-able values, by row id. */
export function templateValues<D extends Drawing>(settings: ToolSettings<D>, drawing: D): Record<string, RowValue> {
  return Object.fromEntries(templateRows(settings).map((row) => [row.id, readRow(drawing, row)]))
}

/** An untrusted template's values: those that fit a row, by row id (unknown
 *  ids and misfits dropped). Null when none fit. */
export function validateTemplateValues<D>(settings: ToolSettings<D>, raw: unknown): Record<string, RowValue> | null {
  if (!isRecord(raw)) return null
  const values: Record<string, RowValue> = {}
  for (const row of templateRows(settings)) {
    if (!Object.prototype.hasOwnProperty.call(raw, row.id)) continue
    const value = validateRowValue(row, raw[row.id])
    if (value !== undefined) values[row.id] = value
  }
  return Object.keys(values).length > 0 ? values : null
}

/** Writes a template's values onto the drawing (rows it lacks keep theirs). */
export function applyTemplateValues<D extends Drawing>(settings: ToolSettings<D>, drawing: D, values: Record<string, unknown>): void {
  for (const row of templateRows(settings)) {
    if (Object.prototype.hasOwnProperty.call(values, row.id)) writeRow(drawing, row, values[row.id])
  }
}

// ----- coordinates ---------------------------------------------------------------

const POINT_KEYS = ['a', 'b', 'c', 'd', 'point', 'anchor'] as const

/**
 * The Coordinates tab's points: the tool's own accessor, else whatever points
 * the drawing has — its a, b, c, d, point and anchor, a points list, or a lone
 * price (horizontal line) or time (vertical line). Null: no Coordinates tab.
 */
export function coordinatesFor<D extends Drawing>(settings: ToolSettings<D>, drawing: D): SettingsCoordinates<D> | null {
  if (settings.coordinates === false) return null
  if (settings.coordinates) return settings.coordinates
  const record = drawing as unknown as Record<string, unknown>
  if (Array.isArray(record.points) && record.points.every(isPoint)) {
    return {
      get: (target) => ((target as unknown as { points: DrawingPoint[] }).points).map((point) => ({ ...point })),
      set: (target, index, point) => {
        const points = (target as unknown as { points: DrawingPoint[] }).points
        if (points[index]) points[index] = { ...points[index], ...definedParts(point) }
      },
    }
  }
  const keys = POINT_KEYS.filter((key) => isPoint(record[key]))
  if (keys.length > 0) {
    return {
      get: (target) => keys.map((key) => ({ ...(target as unknown as Record<string, DrawingPoint>)[key] })),
      set: (target, index, point) => {
        const key = keys[index]
        if (!key) return
        const fields = target as unknown as Record<string, DrawingPoint>
        fields[key] = { ...fields[key], ...definedParts(point) }
      },
    }
  }
  for (const key of ['price', 'time'] as const) {
    if (!isFiniteNumber(record[key])) continue
    return {
      get: (target) => [{ [key]: (target as unknown as Record<string, number>)[key] }],
      set: (target, index, point) => {
        const value = point[key]
        if (index === 0 && value !== undefined) (target as unknown as Record<string, number>)[key] = value
      },
    }
  }
  return null
}

function definedParts(point: CoordinatePoint): Partial<DrawingPoint> {
  const parts: Partial<DrawingPoint> = {}
  if (isFiniteNumber(point.time)) parts.time = point.time
  if (isFiniteNumber(point.price)) parts.price = point.price
  return parts
}

// ----- the editor toolbar ------------------------------------------------------

/** What the floating editor toolbar shows for a spec. */
export interface ToolbarSpec<D> {
  /** The line row its colour / width / style buttons edit, and which of those
   *  show (or a colour row marked `toolbar`: its colour only). */
  line?: { row: LineRow<D> | ColorRow<D>; parts: ReadonlyArray<'color' | 'width' | 'style'> }
  /** The fill row its fill colour edits. */
  fill?: FillRow<D>
  /** The text-style row its text colour / font size edit (tools with a text
   *  hook use the text editor's own controls instead, bold and italic too). */
  text?: { row: TextStyleRow<D>; parts: ReadonlyArray<'color' | 'size' | 'bold' | 'italic'> }
  /** Toggle buttons: checkbox rows marked `toolbar`, and fills' toggles marked `toolbarToggle`. */
  toggles: Array<CheckboxRow<D> | FillRow<D>>
}

const ALL_LINE_PARTS = ['color', 'width', 'style'] as const

export function toolbarSpec<D>(settings: ToolSettings<D>): ToolbarSpec<D> {
  const rows = valueRows(settings)
  const spec: ToolbarSpec<D> = { toggles: [] }
  const line = rows.find((row): row is LineRow<D> => row.type === 'line'
    && (Array.isArray(row.toolbar) || (row.toolbar === undefined && !row.fields && !row.toggle)))
  if (line) spec.line = { row: line, parts: Array.isArray(line.toolbar) ? line.toolbar : ALL_LINE_PARTS }
  else {
    const color = rows.find((row): row is ColorRow<D> => row.type === 'color' && row.toolbar === true)
    if (color) spec.line = { row: color, parts: ['color'] }
  }
  spec.fill = rows.find((row): row is FillRow<D> => row.type === 'fill' && row.toolbar !== false)
  const text = rows.find((row): row is TextStyleRow<D> => row.type === 'textStyle' && row.toolbar !== false)
  if (text) spec.text = { row: text, parts: Array.isArray(text.toolbar) ? text.toolbar : ['color'] }
  for (const row of rows) {
    if ((row.type === 'checkbox' && row.toolbar) || (row.type === 'fill' && row.toggle && row.toolbarToggle)) spec.toggles.push(row)
  }
  return spec
}

// ----- the stand-in spec ---------------------------------------------------------

/** A Fibonacci tool's line or fill colour: a new one draws every level in it (multicolor off). */
function oneColourField(key: 'lineColor' | 'fillColor'): SettingsField<Drawing, string> {
  return {
    get: (drawing) => (drawing as unknown as Record<string, string>)[key],
    set: (drawing, value) => {
      const record = drawing as unknown as Record<string, unknown>
      if (record[key] === value) return
      record[key] = value
      record.multicolor = false
    },
  }
}

/** A Fibonacci tool's zones' opacity: the first visible level's, set on every level. */
const zonesOpacityField: SettingsField<Drawing, number> = {
  get: (drawing) => {
    const record = drawing as unknown as { levels?: FibonacciLevel[]; fillOpacity: number }
    return record.levels?.find((level) => level.visible)?.fillOpacity ?? record.fillOpacity
  },
  set: (drawing, value) => {
    const record = drawing as unknown as { levels?: FibonacciLevel[]; fillOpacity: number }
    record.fillOpacity = value
    if (Array.isArray(record.levels)) record.levels = record.levels.map((level) => ({ ...level, fillOpacity: value }))
  },
}

/**
 * Settings for a tool that hasn't declared its own, made from the fields its
 * drawing has: its line, its fill (a shape's with its Background toggle), a
 * parallel channel's midline, and an annotation's text. It reproduces the
 * editor toolbar each kind had before tools declared settings; a tool family
 * replaces it by declaring `settings` on its modules.
 */
export function fallbackSettings(drawing: Drawing, hasTextHook: boolean): ToolSettings<Drawing> {
  // A Fibonacci tool's levels have colours of their own: picking a line or
  // fill colour draws every level in it (one colour), as the toolbar's patch
  // does, and the fill's opacity is every zone's.
  const fibonacci = hasFibonacciLevels(drawing)
  const fibonacciFill = { color: oneColourField('fillColor'), opacity: zonesOpacityField }
  const style: SettingsRow<Drawing>[] = [fibonacci
    ? { type: 'line', id: 'line', label: 'Line', fields: { color: oneColourField('lineColor'), width: 'lineWidth', style: 'lineStyle', opacity: 'lineOpacity' } }
    : { type: 'line', id: 'line', label: 'Line' }]
  const record = drawing as unknown as Record<string, unknown>
  if (isFilledShapeDrawing(drawing)) {
    style.push({ type: 'fill', id: 'background', label: 'Background', toggle: looseField<boolean>('background'), toolbarToggle: true })
  } else if (isFilledDrawing(drawing)) {
    style.push(fibonacci ? { type: 'fill', id: 'fill', label: 'Fill', fields: fibonacciFill } : { type: 'fill', id: 'fill', label: 'Fill' })
  } else if (isStrictColor(record.fillColor) && typeof record.fillOpacity === 'number') {
    // An annotation's background: its toolbar control is the text editor's.
    style.push(fibonacci
      ? { type: 'fill', id: 'background', label: 'Background', fields: fibonacciFill, toolbar: false }
      : { type: 'fill', id: 'background', label: 'Background', toolbar: false })
  }
  if (drawing.kind === 'parallel-channel') {
    style.push({ type: 'checkbox', id: 'midline', label: 'Midline', value: looseField<boolean>('midline'), toolbar: true })
  }
  const settings: ToolSettings<Drawing> = { style }
  if (hasTextHook && typeof record.text === 'string') {
    settings.text = [
      { type: 'textStyle', id: 'text-style', label: 'Text' },
      { type: 'text', id: 'text', label: 'Text' },
    ]
  }
  return settings
}

// ----- helpers ---------------------------------------------------------------------

/** Longest text a row keeps (the annotations' cap). */
const MAX_TEXT = 2000

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

/** A colour, and only a colour (core/color.ts). */
function isColor(value: unknown): value is string {
  return isStrictColor(value)
}

function isLineEnd(value: unknown): value is LineEnd {
  return value === 'normal' || value === 'arrow'
}

function isLineStyle(value: unknown): value is DrawingLineStyle {
  return value === 'solid' || value === 'dashed' || value === 'dotted'
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function clampWidth(value: number): number {
  return Math.max(1, Math.min(4, Math.round(value)))
}
