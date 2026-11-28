import { defineIndicator, definedIndicator } from '../indicators/extras'
import type { IndicatorDef, IndicatorOutput } from '../indicators/types'
import { INDICATOR_CATALOGUE, type IndicatorCatalogueEntry } from './indicator-catalogue'
import { toBarData } from './bars'
import { getScript, SCRIPT_PREFIX } from './scripts'
import type { BarData } from './types'

/** Where an indicator draws: over the price ('main') or in a pane of its own below it ('separate'). */
export type IndicatorPane = 'main' | 'separate'

/** One built-in indicator, as getSupportedIndicators() lists it. */
export interface IndicatorInfo {
  /** What createIndicator takes, e.g. 'VOL'. */
  name: string
  /** Other names it answers to. */
  aliases: readonly string[]
  /** Its full name, e.g. 'Relative Strength Index'. */
  title: string
  /** Where it draws by default. */
  pane: IndicatorPane
  category: string
  /** Its inputs and their defaults, e.g. { length: 14 }. */
  params: Readonly<Record<string, number>>
}

/** Extra names, to the name they stand for. */
const ALIASES: Readonly<Record<string, string>> = {
  VOLUME: 'VOL',
  MA: 'SMA',
  BB: 'BOLL',
  BOLLINGER: 'BOLL',
  WILLIAMSR: 'WR',
  STOCHASTIC: 'STOCH',
}

/**
 * What the chart needs to add an indicator: its id, where it draws and its
 * inputs with their defaults. A built-in's comes from the catalogue, so adding
 * one doesn't wait for its script; the script loads behind it.
 */
export interface ResolvedIndicator {
  id: string
  placement: IndicatorDef['placement']
  params: ReadonlyArray<{ key: string; default: number }>
}

function resolvedOf(entry: IndicatorCatalogueEntry): ResolvedIndicator {
  return {
    id: entry.id,
    placement: entry.pane === 'main' ? 'overlay' : 'pane',
    params: Object.entries(entry.params).map(([key, value]) => ({ key, default: value })),
  }
}

const BY_NAME: ReadonlyMap<string, ResolvedIndicator> = new Map(INDICATOR_CATALOGUE.map((entry) => [entry.name, resolvedOf(entry)]))

/** Is `id` a built-in's (its script loads with the other built-ins)? */
export function isBuiltinIndicator(id: string): boolean {
  return INDICATOR_CATALOGUE.some((entry) => entry.id === id)
}

/** Every built-in indicator, in menu order (price overlays first, then panes). */
export function builtinIndicators(): IndicatorInfo[] {
  return INDICATOR_CATALOGUE.map((entry) => ({
    name: entry.name,
    aliases: Object.entries(ALIASES).filter(([, target]) => target === entry.name).map(([alias]) => alias),
    title: entry.title,
    pane: entry.pane,
    category: entry.category,
    params: { ...entry.params },
  }))
}

/** Prefix of a run-time indicator's id, so it can never clash with a built-in's. */
const CUSTOM_PREFIX = 'user:'
const customNames = new Map<string, string>()

/** The built-in a name stands for (any case, aliases included), or the custom indicator by that name. */
export function resolveIndicator(name: string): ResolvedIndicator | null {
  if (typeof name !== 'string' || name.trim() === '') return null
  const key = name.trim()
  // A saved script's indicator, while the script is in the list.
  if (key.startsWith(SCRIPT_PREFIX)) return getScript(key.slice(SCRIPT_PREFIX.length)) ? definedIndicator(key) ?? null : null
  const custom = customNames.get(key)
  if (custom) return definedIndicator(custom) ?? null
  const upper = key.toUpperCase()
  return BY_NAME.get(ALIASES[upper] ?? upper) ?? null
}

/** A custom indicator's calculation: the bars, oldest first, and its inputs; one value per bar. */
export type CustomIndicatorCalc = (
  bars: readonly BarData[],
  params: Readonly<Record<string, number>>,
) => ReadonlyArray<number | null | undefined> | Readonly<Record<string, ReadonlyArray<number | null | undefined>>>

export interface CustomIndicatorOptions {
  /** 'separate' (default): a pane of its own; 'main': over the price. */
  pane?: IndicatorPane
  /** Its inputs and their defaults, handed to the calculation. */
  params?: Record<string, number>
  /** Line colours, in the order of the lines. */
  colors?: readonly string[]
  /** Fix the pane's scale, e.g. [0, 100]. */
  range?: [number, number]
}

const PALETTE = ['#2962ff', '#ff6d00', '#9c27b0', '#00897b', '#e91e63', '#795548']

/** One value per bar: a missing or non-finite value is a gap, extra values are dropped. */
function aligned(values: ReadonlyArray<number | null | undefined> | undefined, length: number): (number | null)[] {
  const out = new Array<number | null>(length).fill(null)
  if (!values || typeof (values as ArrayLike<unknown>).length !== 'number') return out
  for (let index = 0; index < length && index < values.length; index += 1) {
    const value = values[index]
    out[index] = typeof value === 'number' && Number.isFinite(value) ? value : null
  }
  return out
}

/**
 * Define (or redefine) a custom indicator. Its name can't be a built-in's.
 * Returns the definition's id.
 */
export function defineCustomIndicator(name: string, calc: CustomIndicatorCalc, options: CustomIndicatorOptions = {}): string {
  if (typeof name !== 'string' || name.trim() === '') throw new TypeError('createCustomIndicator needs a name, e.g. "MY_LINE"')
  if (typeof calc !== 'function') throw new TypeError('createCustomIndicator needs a function that returns one value per bar')
  const key = name.trim()
  const upper = key.toUpperCase()
  if (BY_NAME.has(ALIASES[upper] ?? upper)) throw new Error(`"${key}" is a built-in indicator's name; choose another`)
  const id = `${CUSTOM_PREFIX}${key}`
  const colors = options.colors && options.colors.length > 0 ? options.colors : PALETTE
  const defaults = { ...(options.params ?? {}) }
  const source = sourceOf(calc)
  const definition: IndicatorDef = {
    id,
    label: key,
    shortLabel: key,
    placement: options.pane === 'main' ? 'overlay' : 'pane',
    params: Object.entries(defaults).map(([param, value]) => ({ key: param, label: param, default: value })),
    range: options.range,
    category: 'Custom',
    // The legend's { } shows the function as the page has it (minified where the page's build minifies); not a
    // built-in or bound function's "[native code]".
    ...(source !== undefined ? { source } : {}),
    compute(candles, params) {
      const result = calc(candles.map(toBarData), { ...defaults, ...params })
      const lines: Array<[string, ReadonlyArray<number | null | undefined>]> = Array.isArray(result)
        ? [[key, result as ReadonlyArray<number | null | undefined>]]
        : Object.entries((result ?? {}) as Record<string, ReadonlyArray<number | null | undefined>>)
      return lines.map(([line, values], index): IndicatorOutput => ({
        name: line,
        values: aligned(values, candles.length),
        color: colors[index % colors.length],
      }))
    },
  }
  customNames.set(key, id)
  defineIndicator(definition)
  return id
}

function sourceOf(calc: unknown): string | undefined {
  const text = Function.prototype.toString.call(calc)
  return /\{\s*\[native code\]\s*\}\s*$/.test(text) ? undefined : text
}

/** The custom indicators made on this page, by name, to their definition's id (the indicator menu lists them). */
export const customIndicatorIds = (): ReadonlyMap<string, string> => customNames
