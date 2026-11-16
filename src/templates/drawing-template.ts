/**
 * Drawing-template logic: pull the settings out of a drawing, validate an
 * untrusted settings payload, and apply one back onto a drawing. Pure — the
 * DrawingLayer wraps applyDrawingTemplate in its history/persist plumbing.
 */
import { DEFAULT_DRAWING_FILL, DEFAULT_DRAWING_STYLE } from '../drawings/defaults'
import {
  cloneFibonacciLevels,
  isFibonacciLevel,
  normalizeFibonacciLevels,
} from '../drawings/fibonacci'
import { newDrawingOf, settingsFor, settingsForKind } from '../drawings/drawing-settings'
import { toolForStoredKind } from '../drawings/tools'
import { defaultLevelsFor, hasExtendOption, hasFibonacciLevels } from '../drawings/tools/fibonacci-shared'
import { applyTemplateValues, templateValues, validateTemplateValues } from '../drawings/tools/settings-kit'
import type { Drawing, DrawingKind, FibonacciLevel, IntervalVisibility, WaveDegree } from '../drawings/types'
import {
  INTERVAL_VISIBILITY_LABELS,
  isElliottWaveDrawing,
  isResolutionVisibility,
  WAVE_DEGREE_BY_ID,
} from '../drawings/types'
import type {
  DrawingTemplatePayload,
  DrawingTemplateFamily,
  ElliottTemplateSettings,
  FibonacciTemplateKind,
  FibonacciTemplateSettings,
  TemplateResult,
} from './schema'
import { isColor } from '../core/color'
import { templateError } from './schema'

const FIBONACCI_KINDS: readonly FibonacciTemplateKind[] = [
  'fibonacci-retracement', 'fibonacci-extension', 'fibonacci-time-zones',
  'fibonacci-speed-fan', 'fibonacci-channel', 'fibonacci-circle', 'fibonacci-time-extension', 'fibonacci-wedge',
]
const LINE_STYLES = ['solid', 'dashed', 'dotted'] as const

export function isFibonacciTemplateKind(kind: string): kind is FibonacciTemplateKind {
  return (FIBONACCI_KINDS as readonly string[]).includes(kind)
}

/** Which template family a drawing kind takes: Fibonacci and Elliott have
 *  their own; every other tool saves its settings rows ('tool'). */
export function templateFamilyFor(kind: DrawingKind): DrawingTemplateFamily {
  // A Fibonacci tool that declares its own settings saves them as a tool's;
  // its older 'fibonacci' templates still apply (see applyDrawingTemplate).
  if (isFibonacciTemplateKind(kind)) return toolForStoredKind(kind)?.settings ? 'tool' : 'fibonacci'
  if (kind.startsWith('elliott-')) return 'elliott'
  return 'tool'
}

/** Elliott templates fit any wave kind; Fibonacci and tool ones only their own
 *  tool, since each tool's settings mean something different. */
export function isTemplateCompatible(payload: DrawingTemplatePayload, kind: DrawingKind): boolean {
  if (payload.family === 'elliott') return templateFamilyFor(kind) === 'elliott'
  return payload.drawingKind === kind
}

export function defaultLevelsForKind(kind: FibonacciTemplateKind): FibonacciLevel[] {
  return defaultLevelsFor(kind)()
}

/** Tools whose levels are time ratios fill more faintly by default. */
function defaultFillOpacityFor(kind: FibonacciTemplateKind): number {
  return kind === 'fibonacci-time-zones' || kind === 'fibonacci-time-extension' ? 0.08 : 0.12
}

/** The settings a freshly drawn tool starts with (mirrors DrawingLayer.createDrawing). */
export function defaultTemplatePayload(kind: DrawingKind): DrawingTemplatePayload | null {
  const family = templateFamilyFor(kind)
  const line = {
    lineColor: DEFAULT_DRAWING_STYLE.lineColor,
    lineOpacity: DEFAULT_DRAWING_STYLE.lineOpacity,
    lineWidth: DEFAULT_DRAWING_STYLE.lineWidth,
    lineStyle: DEFAULT_DRAWING_STYLE.lineStyle,
  }
  if (family === 'elliott') {
    return { family, settings: { ...line, degree: 'minor', linesHidden: false, intervalVisibility: 'all' } }
  }
  if (family === 'fibonacci' && isFibonacciTemplateKind(kind)) {
    const settings: FibonacciTemplateSettings = {
      ...line,
      levels: defaultLevelsForKind(kind),
      multicolor: true,
      fillColor: DEFAULT_DRAWING_FILL.fillColor,
      fillOpacity: defaultFillOpacityFor(kind),
      fillsHidden: false,
      linesHidden: false,
    }
    if (hasExtendOption(kind)) {
      settings.extendLeft = false
      settings.extendRight = false
    }
    return { family, drawingKind: kind, settings }
  }
  const fresh = newDrawingOf(kind)
  return fresh ? extractDrawingSettings(fresh) : null
}

/** Snapshot a drawing's template-able settings, or null for kinds without templates. */
export function extractDrawingSettings(drawing: Drawing): DrawingTemplatePayload | null {
  if (isElliottWaveDrawing(drawing)) {
    const settings: ElliottTemplateSettings = {
      lineColor: drawing.lineColor,
      lineOpacity: drawing.lineOpacity,
      lineWidth: drawing.lineWidth,
      lineStyle: drawing.lineStyle,
      degree: drawing.degree,
      linesHidden: drawing.linesHidden === true,
      intervalVisibility: drawing.intervalVisibility,
    }
    if (drawing.resolutionVisibility) settings.resolutionVisibility = structuredCloneJson(drawing.resolutionVisibility)
    return { family: 'elliott', settings }
  }
  if (hasFibonacciLevels(drawing) && templateFamilyFor(drawing.kind) === 'fibonacci') {
    const settings: FibonacciTemplateSettings = {
      lineColor: drawing.lineColor,
      lineOpacity: drawing.lineOpacity,
      lineWidth: drawing.lineWidth,
      lineStyle: drawing.lineStyle,
      levels: cloneFibonacciLevels(normalizeFibonacciLevels(drawing.levels, () => defaultLevelsForKind(drawing.kind))),
      multicolor: drawing.multicolor !== false,
      fillsHidden: drawing.fillsHidden === true,
      linesHidden: drawing.linesHidden === true,
    }
    if (drawing.fillColor !== undefined) settings.fillColor = drawing.fillColor
    if (drawing.fillOpacity !== undefined) settings.fillOpacity = drawing.fillOpacity
    if (hasExtendOption(drawing.kind)) {
      const extendable = drawing as { extendLeft?: boolean; extendRight?: boolean }
      settings.extendLeft = extendable.extendLeft === true
      settings.extendRight = extendable.extendRight === true
    }
    return { family: 'fibonacci', drawingKind: drawing.kind, settings }
  }
  return { family: 'tool', drawingKind: drawing.kind, settings: templateValues(settingsFor(drawing), drawing) }
}

/** Same settings, ignoring level ids (which applying a template regenerates). */
export function templatePayloadsEqual(a: DrawingTemplatePayload, b: DrawingTemplatePayload): boolean {
  const strip = (payload: DrawingTemplatePayload): string => JSON.stringify(payload, (key, value: unknown) => (key === 'id' ? undefined : value))
  return strip(a) === strip(b)
}

/**
 * Returns a restyled copy of `drawing`, or null when the template does not fit
 * it. Geometry, id, name and lock state are never touched.
 */
export function applyDrawingTemplate<T extends Drawing>(drawing: T, payload: DrawingTemplatePayload): T | null {
  if (!isTemplateCompatible(payload, drawing.kind)) return null
  const next = structuredCloneJson(drawing) as Drawing
  if (payload.family === 'tool') {
    if (templateFamilyFor(next.kind) !== 'tool') return null
    applyTemplateValues(settingsFor(next), next, payload.settings)
    return next as T
  }
  const { settings } = payload
  next.lineColor = settings.lineColor
  next.lineOpacity = clamp01(settings.lineOpacity)
  next.lineWidth = clampWidth(settings.lineWidth)
  next.lineStyle = settings.lineStyle
  if (payload.family === 'elliott' && isElliottWaveDrawing(next)) {
    const elliott = payload.settings
    next.degree = elliott.degree
    next.linesHidden = elliott.linesHidden
    next.intervalVisibility = elliott.intervalVisibility
    next.resolutionVisibility = elliott.resolutionVisibility ? structuredCloneJson(elliott.resolutionVisibility) : undefined
    return next as T
  }
  if (
    payload.family === 'fibonacci'
    && hasFibonacciLevels(next)
  ) {
    const fib = payload.settings
    next.levels = cloneFibonacciLevels(fib.levels, true)
    next.multicolor = fib.multicolor
    next.fillsHidden = fib.fillsHidden
    next.linesHidden = fib.linesHidden
    if (fib.fillColor !== undefined) next.fillColor = fib.fillColor
    if (fib.fillOpacity !== undefined) next.fillOpacity = clamp01(fib.fillOpacity)
    if (hasExtendOption(next.kind)) {
      const extendable = next as { extendLeft?: boolean; extendRight?: boolean }
      extendable.extendLeft = fib.extendLeft === true
      extendable.extendRight = fib.extendRight === true
    }
    return next as T
  }
  return null
}

/** Validates an untrusted drawing payload (a file, a server, storage). */
export function validateDrawingPayload(raw: unknown): TemplateResult<DrawingTemplatePayload> {
  if (!isRecord(raw)) return templateError('invalid-payload', 'Drawing template has no settings.')
  const settings = raw.settings
  if (!isRecord(settings)) return templateError('invalid-payload', 'Drawing template has no settings.')

  if (raw.family === 'tool') {
    const kind = raw.drawingKind
    const tool = toolForStoredKind(kind)
    if (!tool || templateFamilyFor(tool.kind) !== 'tool') {
      return templateError('invalid-payload', 'Drawing template names an unknown tool.')
    }
    const spec = settingsForKind(tool.kind)
    const values = spec ? validateTemplateValues(spec, settings) : null
    if (!values) return templateError('invalid-payload', 'Drawing template has no settings this tool takes.')
    return { ok: true, value: { family: 'tool', drawingKind: tool.kind, settings: values } }
  }

  const line = validateLineSettings(settings)
  if (!line) return templateError('invalid-payload', 'Drawing template line style is invalid.')

  if (raw.family === 'elliott') {
    const degree = settings.degree
    if (typeof degree !== 'string' || !Object.hasOwn(WAVE_DEGREE_BY_ID, degree)) {
      return templateError('invalid-payload', 'Elliott template has an unknown wave degree.')
    }
    const visibility = settings.intervalVisibility
    if (typeof visibility !== 'string' || !Object.hasOwn(INTERVAL_VISIBILITY_LABELS, visibility)) {
      return templateError('invalid-payload', 'Elliott template has an unknown interval visibility.')
    }
    if (settings.resolutionVisibility !== undefined && !isResolutionVisibility(settings.resolutionVisibility)) {
      return templateError('invalid-payload', 'Elliott template has invalid resolution visibility.')
    }
    const elliott: ElliottTemplateSettings = {
      ...line,
      degree: degree as WaveDegree,
      linesHidden: settings.linesHidden === true,
      intervalVisibility: visibility as IntervalVisibility,
    }
    if (settings.resolutionVisibility !== undefined) {
      elliott.resolutionVisibility = structuredCloneJson(settings.resolutionVisibility) as ElliottTemplateSettings['resolutionVisibility']
    }
    return { ok: true, value: { family: 'elliott', settings: elliott } }
  }

  if (raw.family === 'fibonacci') {
    const kind = raw.drawingKind
    if (typeof kind !== 'string' || !isFibonacciTemplateKind(kind)) {
      return templateError('invalid-payload', 'Fibonacci template names an unknown tool.')
    }
    if (!Array.isArray(settings.levels) || settings.levels.length === 0 || !settings.levels.every(isFibonacciLevel)) {
      return templateError('invalid-payload', 'Fibonacci template levels are invalid.')
    }
    if (settings.fillColor !== undefined && !isColor(settings.fillColor)) {
      return templateError('invalid-payload', 'Fibonacci template fill colour is invalid.')
    }
    if (settings.fillOpacity !== undefined && !isFiniteNumber(settings.fillOpacity)) {
      return templateError('invalid-payload', 'Fibonacci template fill opacity is invalid.')
    }
    const fib: FibonacciTemplateSettings = {
      ...line,
      levels: cloneFibonacciLevels(normalizeFibonacciLevels(settings.levels as FibonacciLevel[]), true),
      multicolor: settings.multicolor !== false,
      fillsHidden: settings.fillsHidden === true,
      linesHidden: settings.linesHidden === true,
    }
    if (isColor(settings.fillColor)) fib.fillColor = settings.fillColor
    if (isFiniteNumber(settings.fillOpacity)) fib.fillOpacity = clamp01(settings.fillOpacity)
    if (hasExtendOption(kind)) {
      fib.extendLeft = settings.extendLeft === true
      fib.extendRight = settings.extendRight === true
    }
    return { ok: true, value: { family: 'fibonacci', drawingKind: kind, settings: fib } }
  }

  return templateError('invalid-payload', 'Drawing template family is not supported.')
}

function validateLineSettings(settings: Record<string, unknown>): Pick<ElliottTemplateSettings, 'lineColor' | 'lineOpacity' | 'lineWidth' | 'lineStyle'> | null {
  const { lineColor, lineOpacity, lineWidth, lineStyle } = settings
  // A colour, nothing else: it is put into the page's styles.
  if (!isColor(lineColor)) return null
  if (!isFiniteNumber(lineOpacity) || !isFiniteNumber(lineWidth)) return null
  if (typeof lineStyle !== 'string' || !(LINE_STYLES as readonly string[]).includes(lineStyle)) return null
  return {
    lineColor,
    lineOpacity: clamp01(lineOpacity),
    lineWidth: clampWidth(lineWidth),
    lineStyle: lineStyle as ElliottTemplateSettings['lineStyle'],
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

/** Same bounds DrawingLayer.updateSelected enforces. */
function clampWidth(value: number): number {
  return Math.max(1, Math.min(4, Math.round(value)))
}

function structuredCloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}
