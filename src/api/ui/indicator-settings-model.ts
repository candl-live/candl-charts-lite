// What the indicator settings dialog shows and the changes it makes, apart from how it looks:
// each row from what the chart says (getIndicators, and the indicator's own inputs and lines once
// its script has run), and each change as the updateIndicator / setIndicatorVisible call it makes.
import type { ChartIndicator } from '../chart'
import type { UpdateIndicatorOptions } from '../indicator-update'

/** An input as the indicator's script describes it; before the script is in, only its key and value are known. */
export interface InputSpec {
  key: string
  label: string
  default: number
  min?: number
  max?: number
  step?: number
  options?: ReadonlyArray<{ label: string; value: number }>
}

/** One row of the Inputs tab. */
export interface InputRow {
  key: string
  label: string
  value: number
  min?: number
  max?: number
  step?: number
  /** A choice among these (a drop-down), not a number. */
  options?: ReadonlyArray<{ label: string; value: number }>
}

/** A key as a label, while the script that names it isn't in: 'maLength' → 'Ma length'. */
export function keyLabel(key: string): string {
  const words = key.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** The Inputs tab's rows: the script's inputs in its order, with the values the indicator has now. */
export function inputRows(indicator: Pick<ChartIndicator, 'params'>, specs: readonly InputSpec[] | null): InputRow[] {
  if (!specs) return Object.entries(indicator.params).map(([key, value]) => ({ key, label: keyLabel(key), value }))
  return specs.map((spec) => ({
    key: spec.key,
    label: spec.label || keyLabel(spec.key),
    value: indicator.params[spec.key] ?? spec.default,
    ...(spec.min !== undefined ? { min: spec.min } : {}),
    ...(spec.max !== undefined ? { max: spec.max } : {}),
    ...(spec.step !== undefined ? { step: spec.step } : {}),
    ...(spec.options && spec.options.length > 0 ? { options: spec.options } : {}),
  }))
}

/** A number as typed ('1,5' too); null for anything else. */
export function parseNumber(text: string | number): number | null {
  if (typeof text === 'number') return Number.isFinite(text) ? text : null
  const trimmed = String(text).trim().replace(',', '.')
  if (trimmed === '' || !/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(trimmed)) return null
  const value = Number(trimmed)
  return Number.isFinite(value) ? value : null
}

/**
 * What changing an input to `raw` does: the updateIndicator change, the number kept to the input's
 * limits (and whole where its step is); null when it isn't a number, or isn't one of its choices,
 * or is what the input already has.
 */
export function inputChange(row: InputRow, raw: string | number): UpdateIndicatorOptions | null {
  let value = parseNumber(raw)
  if (value === null) return null
  if (row.options) {
    if (!row.options.some((option) => option.value === value)) return null
  } else {
    if (row.step !== undefined && Number.isInteger(row.step) && row.step >= 1) value = Math.round(value)
    if (row.min !== undefined) value = Math.max(row.min, value)
    if (row.max !== undefined) value = Math.min(row.max, value)
  }
  return value === row.value ? null : { params: { [row.key]: value } }
}

/** A line the indicator draws, as the Style tab shows it. */
export interface ColourRow {
  /** Its name, as updateIndicator's colors take it. */
  line: string
  title: string
  colour: string
}

/** A line the script drew: its name, its colour, and how it draws. */
export interface DrawnLine {
  name: string
  color: string
  style?: string
}

/** Words a line's name writes in capitals. */
const ACRONYMS = new Set(['rsi', 'ma', 'sma', 'ema', 'wma', 'macd', 'bb', 'vwap', 'atr', 'adx', 'cci', 'obv', 'dmi', 'mfi', 'cvd', 'ppo'])

/** Styles that colour bars or the background bar by bar: no swatch for them. */
const BAR_BY_BAR = new Set(['barcolor', 'bgcolor', 'candles', 'bars'])

/**
 * The Style tab's rows: each line the indicator drew, in order, in the colour it has now (one set
 * with updateIndicator first). A name used twice is listed once (updateIndicator names lines).
 */
export function colourRows(lines: readonly DrawnLine[], indicator: Pick<ChartIndicator, 'colors'>, shortName = ''): ColourRow[] {
  const seen = new Set<string>()
  const rows: ColourRow[] = []
  for (const line of lines) {
    if (seen.has(line.name) || BAR_BY_BAR.has(line.style ?? '') || typeof line.color !== 'string') continue
    seen.add(line.name)
    const spaced = line.name.replace(/_+/g, ' ').trim().replace(/[a-z]+/gi, (word) => (ACRONYMS.has(word.toLowerCase()) ? word.toUpperCase() : word))
    const title = shortName && line.name.toLowerCase() === shortName.toLowerCase() ? shortName : spaced.charAt(0).toUpperCase() + spaced.slice(1)
    rows.push({ line: line.name, title, colour: indicator.colors?.[line.name] ?? line.color })
  }
  return rows
}

/** Colouring one line: the updateIndicator change. */
export const colourChange = (line: string, colour: string): UpdateIndicatorOptions => ({ colors: { [line]: colour } })

/** What the dialog opened with: Cancel puts it back. */
export interface Opened {
  params: Record<string, number>
  visible: boolean
  /** Each line's colour as the Style tab first showed it. */
  colours: Record<string, string>
}

export function openedWith(indicator: ChartIndicator, rows: readonly ColourRow[]): Opened {
  return { params: { ...indicator.params }, visible: indicator.visible, colours: Object.fromEntries(rows.map((row) => [row.line, row.colour])) }
}

/**
 * What Cancel does, from what the indicator has now: the inputs that changed back to theirs, the
 * lines coloured since back to the colour they showed, and its visibility back if it changed.
 */
export function cancelChanges(opened: Opened, now: ChartIndicator): { update: UpdateIndicatorOptions | null; visible: boolean | null } {
  const params: Record<string, number> = {}
  for (const [key, value] of Object.entries(opened.params)) if (now.params[key] !== value) params[key] = value
  const colors: Record<string, string> = {}
  for (const [line, colour] of Object.entries(now.colors ?? {})) {
    const before = opened.colours[line]
    if (before !== undefined && before !== colour) colors[line] = before
  }
  const update: UpdateIndicatorOptions = {}
  if (Object.keys(params).length > 0) update.params = params
  if (Object.keys(colors).length > 0) update.colors = colors
  return { update: Object.keys(update).length > 0 ? update : null, visible: now.visible === opened.visible ? null : opened.visible }
}

/** Defaults ▸ Reset settings: every input back to the script's default (null when they all are). */
export function resetChange(rows: readonly InputRow[], specs: readonly InputSpec[] | null): UpdateIndicatorOptions | null {
  if (!specs) return null
  const params: Record<string, number> = {}
  for (const spec of specs) {
    const row = rows.find((entry) => entry.key === spec.key)
    if (row && row.value !== spec.default) params[spec.key] = spec.default
  }
  return Object.keys(params).length > 0 ? { params } : null
}
