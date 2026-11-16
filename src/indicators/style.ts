/**
 * An indicator copy's look, as its settings' Style tab sets it: each
 * plot's colour, opacity, width, dash, plot type, price line and whether it
 * shows; each level's colour, dash, value and whether it shows; each level
 * fill's colour and opacity. Kept on the instance (`styles`) and applied to a
 * fresh result every time it's drawn, so a change shows at once without
 * running the script again. Also: the copy's precision, what the legend and
 * the price scale show of it, and which intervals it shows on, read back from
 * storage.
 */
import { parseRgba } from '../chart/contrast'
import { wellFormed } from '../core/text'
import { isResolutionVisibility, type ResolutionVisibility } from '../chart/resolution-visibility'
import { isColorsOnly, type IndicatorDef, type IndicatorLevel, type IndicatorLevelFill, type IndicatorOutput, type PlotStyleOverride, type PlotType, type Series } from './types'
import { isColor as isStrictColor } from '../core/color'

/** The plot types the Style tab offers, in its order. */
export const PLOT_TYPES: readonly { value: PlotType; label: string }[] = [
  { value: 'line', label: 'Line' },
  { value: 'line-breaks', label: 'Line with breaks' },
  { value: 'stepline', label: 'Step line' },
  { value: 'stepline-breaks', label: 'Step line with breaks' },
  { value: 'stepline-diamonds', label: 'Step line with diamonds' },
  { value: 'histogram', label: 'Histogram' },
  { value: 'cross', label: 'Cross' },
  { value: 'area', label: 'Area' },
  { value: 'area-breaks', label: 'Area with breaks' },
  { value: 'columns', label: 'Columns' },
  { value: 'circles', label: 'Circles' },
]

export const STYLE_LINE_WIDTHS = [1, 2, 3, 4] as const
export const STYLE_LINE_DASHES = ['solid', 'dashed', 'dotted'] as const
/** Decimals a copy can be set to show (Precision: Default, or 0 to this). */
export const PRECISION_MAX = 8

/** What a copy's settings keep besides its inputs (all optional: absent is the script's own look). */
export interface IndicatorDisplay {
  styles?: Record<string, PlotStyleOverride>
  precision?: number
  scaleLabels?: boolean
  legendValues?: boolean
  legendInputs?: boolean
  resolutionVisibility?: ResolutionVisibility
}

/** The parts of a run the Style tab can change. */
export interface StyledParts {
  outputs: IndicatorOutput[]
  levels: IndicatorLevel[]
  levelFills: IndicatorLevelFill[]
}

// ----- keys -------------------------------------------------------------------------

/** Each plot's key, in order: `plot:<name>`, then `plot:<name>#2`… for a name used again. Never with
 *  half of a character in it (core/text.ts): a store may refuse it. */
export function plotKeys(outputs: readonly Pick<IndicatorOutput, 'name'>[]): string[] {
  const seen = new Map<string, number>()
  return outputs.map((output) => {
    const name = wellFormed(output.name)
    const count = (seen.get(name) ?? 0) + 1
    seen.set(name, count)
    return count === 1 ? `plot:${name}` : `plot:${name}#${count}`
  })
}

export const levelKey = (index: number): string => `level:${index}`
export const levelFillKey = (index: number): string => `levelfill:${index}`

/** A style's key, as it is stored: a plot's name of 1 to 80 characters (an emoji is one, as the
 *  account counts them), never half of one; a level's or a level fill's index. */
const KEY = /^(plot:(?:[^\n\uD800-\uDFFF]|[\uD800-\uDBFF][\uDC00-\uDFFF]){1,80}|level:\d{1,3}|levelfill:\d{1,3})$/

// ----- colours ----------------------------------------------------------------------

/** `color` at `opacity` (0–1), as rgba(); `color` itself when it can't be read. */
export function withOpacity(color: string, opacity: number): string {
  const rgba = parseRgba(color)
  if (!rgba) return color
  const alpha = Math.round(Math.max(0, Math.min(1, opacity)) * 1000) / 1000
  return `rgba(${Math.round(rgba[0])}, ${Math.round(rgba[1])}, ${Math.round(rgba[2])}, ${alpha})`
}

/** A colour's own opacity (0–1); 1 when it can't be read. */
export function opacityOf(color: string): number {
  return parseRgba(color)?.[3] ?? 1
}

/** A colour without its opacity, as rgb(); itself when it can't be read. */
export function opaque(color: string): string {
  const rgba = parseRgba(color)
  return rgba ? `rgb(${Math.round(rgba[0])}, ${Math.round(rgba[1])}, ${Math.round(rgba[2])})` : color
}

// ----- plot types -------------------------------------------------------------------

/** No value between two values somewhere: a line drawn there breaks. */
function hasGap(values: Series): boolean {
  let started = false
  let gap = false
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index]
    if (value !== null && Number.isFinite(value)) {
      if (gap) return true
      started = true
    } else if (started) gap = true
  }
  return false
}

/** How a plot is drawn before anyone changes it, in the Style tab's words: a line,
 *  step line or area with a gap in it reads "with breaks", as that's how it's drawn.
 *  Null for what has no plot type (a fill between plots, candle colouring). */
export function scriptPlotType(output: IndicatorOutput): PlotType | null {
  switch (output.style ?? 'line') {
    case 'line': return hasGap(output.values) ? 'line-breaks' : 'line'
    case 'stepline': return hasGap(output.values) ? 'stepline-breaks' : 'stepline'
    case 'area': return hasGap(output.values) ? 'area-breaks' : 'area'
    case 'histogram': return 'histogram'
    case 'columns': return 'columns'
    case 'circles': return 'circles'
    case 'cross': return 'cross'
    default: return null
  }
}

/** `output` drawn as `type`. */
function withPlotType(output: IndicatorOutput, type: PlotType): IndicatorOutput {
  const next: IndicatorOutput = { ...output }
  delete next.bridgeGaps
  delete next.diamonds
  switch (type) {
    case 'line': return { ...next, style: 'line', bridgeGaps: true }
    case 'line-breaks': return { ...next, style: 'line' }
    case 'stepline': return { ...next, style: 'stepline', bridgeGaps: true }
    case 'stepline-breaks': return { ...next, style: 'stepline' }
    case 'stepline-diamonds': return { ...next, style: 'stepline', diamonds: true }
    case 'area': return { ...next, style: 'area', bridgeGaps: true }
    case 'area-breaks': return { ...next, style: 'area' }
    default: return { ...next, style: type }
  }
}

/** Whether a plot drawn as `type` is a line, with a width and a dash. */
export function plotTypeHasLine(type: PlotType | null): boolean {
  return type === 'line' || type === 'line-breaks' || type === 'stepline' || type === 'stepline-breaks'
    || type === 'stepline-diamonds' || type === 'area' || type === 'area-breaks' || type === 'cross'
}

// ----- applying -------------------------------------------------------------------------

/** `parts` as `styles` have them drawn: what's hidden left out, the rest restyled. */
export function applyStyles(parts: StyledParts, styles: Readonly<Record<string, PlotStyleOverride>> | undefined): StyledParts {
  if (!styles || Object.keys(styles).length === 0) return parts
  const keys = plotKeys(parts.outputs)
  const outputs = parts.outputs.flatMap((output, index): IndicatorOutput[] => {
    const style = styles[keys[index]]
    if (!style) return [output]
    if (style.hidden) return []
    const type = scriptPlotType(output)
    let next: IndicatorOutput = style.plotType && type !== null ? withPlotType(output, style.plotType) : { ...output }
    if (next.style === 'fill') {
      if (style.color !== undefined) next.color = opaque(style.color)
      if (style.opacity !== undefined) next.fillOpacity = style.opacity
    } else if (style.color !== undefined || style.opacity !== undefined) {
      next.color = withOpacity(style.color ?? opaque(output.color), style.opacity ?? opacityOf(output.color))
    }
    if (style.lineWidth !== undefined) next.lineWidth = style.lineWidth
    if (style.lineStyle !== undefined) next.lineStyle = style.lineStyle
    if (style.upColor !== undefined) next.upColor = style.upColor
    if (style.downColor !== undefined) next.downColor = style.downColor
    if (style.priceLine !== undefined) next.priceLine = style.priceLine
    // A colour picked for the plot is the plot's colour: the script's own
    // colour bar by bar gives way to it.
    if ((style.color !== undefined || style.upColor !== undefined || style.downColor !== undefined) && next.colors) {
      next = { ...next }
      delete next.colors
      // A histogram that crosses zero keeps a side not picked in the colour its
      // swatch shows, not the script's one colour (MACD's below zero isn't green).
      if (output.style === 'histogram' && output.signed) {
        next.upColor = style.upColor ?? histogramSide(output, true)
        next.downColor = style.downColor ?? histogramSide(output, false)
      }
    }
    return [next]
  })
  const moved = new Map<number, number>()
  const levels = parts.levels.flatMap((level, index): IndicatorLevel[] => {
    const style = styles[levelKey(index)]
    if (!style) return [level]
    if (style.value !== undefined && style.value !== level.value) moved.set(level.value, style.value)
    if (style.hidden) return []
    const next: IndicatorLevel = { ...level }
    const base = level.color ?? '#787B86'
    if (style.color !== undefined || style.opacity !== undefined) next.color = withOpacity(style.color ?? opaque(base), style.opacity ?? opacityOf(base))
    if (style.lineStyle !== undefined) next.dash = style.lineStyle
    if (style.value !== undefined) next.value = style.value
    return [next]
  })
  const levelFills = parts.levelFills.flatMap((fill, index): IndicatorLevelFill[] => {
    const style = styles[levelFillKey(index)]
    // A fill between levels follows a level moved to another value.
    const next: IndicatorLevelFill = { ...fill, from: moved.get(fill.from) ?? fill.from, to: moved.get(fill.to) ?? fill.to }
    if (!style) return [next]
    if (style.hidden) return []
    if (style.color !== undefined) next.color = opaque(style.color)
    if (style.opacity !== undefined) next.opacity = style.opacity
    return [next]
  })
  return { outputs, levels, levelFills }
}

/** `styles` with one row's override changed by `change` (a field set to undefined
 *  goes back to the script's); undefined when no override is left. */
export function changedStyles(
  styles: Readonly<Record<string, PlotStyleOverride>> | undefined,
  key: string,
  change: (style: PlotStyleOverride) => void,
): Record<string, PlotStyleOverride> | undefined {
  const next = { ...(styles ?? {}) }
  const style = { ...(next[key] ?? {}) }
  change(style)
  for (const field of Object.keys(style) as Array<keyof PlotStyleOverride>) if (style[field] === undefined) delete style[field]
  if (Object.keys(style).length > 0) next[key] = style
  else delete next[key]
  return Object.keys(next).length > 0 ? next : undefined
}

// ----- the Style tab's rows -------------------------------------------------------------

export type StyleRowKind = 'plot' | 'fill' | 'barcolor' | 'level' | 'levelFill'

/** One row of the Style tab, with what it shows now (the script's look, as styled). */
export interface StyleRow {
  key: string
  kind: StyleRowKind
  title: string
  shown: boolean
  /** Without its opacity. */
  color: string
  opacity: number
  plotType: PlotType | null
  lineWidth: number
  lineStyle: 'solid' | 'dashed' | 'dotted'
  priceLine: boolean
  /** A histogram whose bars cross zero: a colour above and one below. */
  upColor?: string
  downColor?: string
  /** Levels: where the line is. */
  value?: number
}

const PLOT_ACRONYMS = new Set(['rsi', 'ma', 'sma', 'ema', 'wma', 'vwma', 'hma', 'rma', 'dema', 'tema', 'alma', 'lsma', 'macd', 'atr', 'vwap', 'adx', 'dmi', 'di', 'obv', 'cci', 'mfi', 'roc', 'tsi', 'sar', 'ppo', 'bb', 'poc', 'vah', 'val'])
/** Names of people and methods that keep their capital. */
const PLOT_PROPER: Record<string, string> = { bollinger: 'Bollinger', keltner: 'Keltner', donchian: 'Donchian', williams: 'Williams', chaikin: 'Chaikin', ichimoku: 'Ichimoku', fibonacci: 'Fibonacci', hull: 'Hull', wilder: 'Wilder' }

/** An output's name as a title: "basis" → "Basis", "signal_line" → "Signal line",
 *  "rsi-based ma" → "RSI-based MA", "span a" → "Span A". */
export function plotName(name: string): string {
  const words = name.replace(/_+/g, ' ').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return name
  return words.map((word, wordIndex) => word.split('-').map((part, partIndex) => {
    const lower = part.toLowerCase()
    if (PLOT_ACRONYMS.has(lower)) return part.toUpperCase()
    if (PLOT_PROPER[lower]) return PLOT_PROPER[lower]
    // A lone letter after the first word is a series name: "Span A", "%K".
    if (wordIndex > 0 && /^%?[a-z]$/i.test(part)) return part.toUpperCase()
    if (wordIndex === 0 && partIndex === 0) return part.charAt(0).toUpperCase() + part.slice(1)
    return part
  }).join('-')).join(' ')
}


/** A plot's name as the Style tab shows it: the indicator's own short name for
 *  its main plot ("rsi" → "RSI"), else as the Layers panel and the data window
 *  name it ("rsi-based ma" → "RSI-based MA"). */
export function plotTitle(name: string, definition: Pick<IndicatorDef, 'id' | 'shortLabel'>): string {
  const short = definition.shortLabel ?? ''
  if ([definition.id, short].some((own) => own && own.toLowerCase() === name.toLowerCase())) return short || name
  return plotName(name)
}

/** The colour a histogram colouring itself bar by bar (MACD's grows and falls)
 *  draws its latest bar above zero in (`above`), or below it, as the solid colour
 *  its swatch starts with. */
function sideColour(output: IndicatorOutput, above: boolean): string | undefined {
  if (!output.colors) return undefined
  for (let index = output.values.length - 1; index >= 0; index -= 1) {
    const value = output.values[index]
    const colour = output.colors[index]
    if (value === null || !Number.isFinite(value) || !colour || (value >= 0) !== above) continue
    return opaque(colour)
  }
  return undefined
}

/** The colour a histogram that crosses zero starts with above zero (`above`), or
 *  below it: what its swatch shows, and what that side draws in once the other
 *  side is picked. */
function histogramSide(output: IndicatorOutput, above: boolean): string {
  return sideColour(output, above) ?? (above ? output.upColor : output.downColor) ?? output.color
}

/** Every row the Style tab lists for a run: its plots in the script's order,
 *  then its levels, then the fills between levels. `parts` is the run as the
 *  script drew it (before any style). */
export function styleRows(parts: StyledParts, styles: Readonly<Record<string, PlotStyleOverride>> | undefined, definition: Pick<IndicatorDef, 'id' | 'shortLabel'>): StyleRow[] {
  const own = styles ?? {}
  const keys = plotKeys(parts.outputs)
  const plots = parts.outputs.map((output, index): StyleRow => {
    const style = own[keys[index]] ?? {}
    // Candle colouring and the classic background tint are colors bar by bar: a switch, no swatch.
    const kind: StyleRowKind = output.style === 'fill' ? 'fill' : isColorsOnly(output.style) ? 'barcolor' : 'plot'
    const type = scriptPlotType(output)
    return {
      key: keys[index],
      kind,
      title: plotTitle(output.name, definition),
      shown: style.hidden !== true,
      color: style.color ?? opaque(output.color),
      opacity: style.opacity ?? (kind === 'fill' ? output.fillOpacity ?? 0.15 : opacityOf(output.color)),
      plotType: type === null ? null : style.plotType ?? type,
      lineWidth: style.lineWidth ?? Math.max(1, Math.min(4, Math.round(output.lineWidth ?? 1))),
      lineStyle: style.lineStyle ?? output.lineStyle ?? 'solid',
      priceLine: style.priceLine ?? output.priceLine === true,
      ...(output.style === 'histogram' && output.signed ? {
        upColor: style.upColor ?? histogramSide(output, true),
        downColor: style.downColor ?? histogramSide(output, false),
      } : {}),
    }
  })
  const levels = parts.levels.map((level, index): StyleRow => {
    const style = own[levelKey(index)] ?? {}
    const base = level.color ?? '#787B86'
    return {
      key: levelKey(index),
      kind: 'level',
      title: level.name ?? `Level ${index + 1}`,
      shown: style.hidden !== true,
      color: style.color ?? opaque(base),
      opacity: style.opacity ?? opacityOf(base),
      plotType: null,
      lineWidth: 1,
      lineStyle: style.lineStyle ?? level.dash,
      priceLine: false,
      value: style.value ?? level.value,
    }
  })
  const fills = parts.levelFills.map((fill, index): StyleRow => {
    const style = own[levelFillKey(index)] ?? {}
    return {
      key: levelFillKey(index),
      kind: 'levelFill',
      title: parts.levelFills.length > 1 ? `Background ${index + 1}` : 'Background',
      shown: style.hidden !== true,
      color: style.color ?? opaque(fill.color),
      opacity: style.opacity ?? fill.opacity,
      plotType: null,
      lineWidth: 1,
      lineStyle: 'solid',
      priceLine: false,
    }
  })
  return [...plots, ...levels, ...fills]
}

// ----- reading back -------------------------------------------------------------------

// A colour (core/color.ts) in the forms stored styles take: hex, rgb() or hsl(), no names.
const isColor = (value: unknown): value is string => isStrictColor(value) && /^(#|rgb|hsl)/i.test(value)
const isUnit = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1

/** One override as stored, kept only where valid; null when nothing is. */
function styleFrom(value: unknown): PlotStyleOverride | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const raw = value as Record<string, unknown>
  const style: PlotStyleOverride = {}
  if (raw.hidden === true) style.hidden = true
  if (isColor(raw.color)) style.color = raw.color
  if (isUnit(raw.opacity)) style.opacity = raw.opacity
  if (typeof raw.lineWidth === 'number' && (STYLE_LINE_WIDTHS as readonly number[]).includes(raw.lineWidth)) style.lineWidth = raw.lineWidth
  if ((STYLE_LINE_DASHES as readonly unknown[]).includes(raw.lineStyle)) style.lineStyle = raw.lineStyle as PlotStyleOverride['lineStyle']
  if (PLOT_TYPES.some((type) => type.value === raw.plotType)) style.plotType = raw.plotType as PlotType
  if (isColor(raw.upColor)) style.upColor = raw.upColor
  if (isColor(raw.downColor)) style.downColor = raw.downColor
  if (typeof raw.priceLine === 'boolean') style.priceLine = raw.priceLine
  if (typeof raw.value === 'number' && Number.isFinite(raw.value)) style.value = raw.value
  return Object.keys(style).length > 0 ? style : null
}

/** Stored styles, kept only where valid (a style for a plot the script no
 *  longer draws is kept but never used); undefined when there are none. */
export function stylesFrom(value: unknown): Record<string, PlotStyleOverride> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const styles: Record<string, PlotStyleOverride> = {}
  for (const [key, entry] of Object.entries(value as Record<string, unknown>).slice(0, 200)) {
    if (!KEY.test(key)) continue
    const style = styleFrom(entry)
    if (style) styles[key] = style
  }
  return Object.keys(styles).length > 0 ? styles : undefined
}

/** A copy's look as stored (an instance, a template's entry, an account's record), kept only where valid. */
export function displayFrom(source: Record<string, unknown>): IndicatorDisplay {
  const display: IndicatorDisplay = {}
  const styles = stylesFrom(source.styles)
  if (styles) display.styles = styles
  if (typeof source.precision === 'number' && Number.isInteger(source.precision) && source.precision >= 0 && source.precision <= PRECISION_MAX) display.precision = source.precision
  if (source.scaleLabels === false) display.scaleLabels = false
  if (source.legendValues === false) display.legendValues = false
  if (source.legendInputs === false) display.legendInputs = false
  if (isResolutionVisibility(source.resolutionVisibility)) display.resolutionVisibility = source.resolutionVisibility
  return display
}

/** Whether a copy looks exactly as its script draws it. */
export function isPlainDisplay(display: IndicatorDisplay): boolean {
  return Object.keys(displayFrom(display as Record<string, unknown>)).length === 0
}
