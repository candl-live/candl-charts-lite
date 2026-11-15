/**
 * A tool's style for new drawings, the usual way: the style
 * you last gave a drawing of a tool (its colours, widths, dashes, text style,
 * fill, a Fibonacci tool's levels…) is what the next one of that tool starts in,
 * with nothing to save. It's the same set of values a template keeps, so what
 * belongs to one drawing (its points, a position's prices, its text) is never
 * part of it. Template ▸ Apply defaults puts a drawing back in the built-in
 * style, and that becomes what new ones start in again.
 *
 * Kept in the chart's store (`candl.drawing-defaults.v1`). Only a style that
 * differs from the tool's built-in one is kept. The document is keyed by
 * drawing kind, each value a template payload whose `drawingKind` is its key
 * (none for Elliott waves), within the sizes below, so a host can save it to
 * a server as it is.
 */
import {
  applyDrawingTemplate,
  defaultTemplatePayload,
  extractDrawingSettings,
  isTemplateCompatible,
  templatePayloadsEqual,
  validateDrawingPayload,
} from '../templates/drawing-template'
import type { DrawingTemplatePayload } from '../templates/schema'
import { workspaceStorage } from '../core/storage'
import { toolForStoredKind } from './tools'
import type { Drawing, DrawingKind } from './types'

export const TOOL_DEFAULTS_KEY = 'candl.drawing-defaults.v1'

/** Each tool's remembered style, by drawing kind. */
export type ToolDefaults = Partial<Record<string, DrawingTemplatePayload>>

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)

/** A stored or synced copy as a valid document: only known tools, each with a payload that fits it. */
export function sanitizeToolDefaults(raw: unknown): ToolDefaults {
  if (!isRecord(raw)) return {}
  const defaults: ToolDefaults = {}
  for (const [kind, value] of Object.entries(raw)) {
    if (!toolForStoredKind(kind)) continue
    const checked = validateDrawingPayload(value)
    if (checked.ok && isTemplateCompatible(checked.value, kind as DrawingKind)) defaults[kind] = checked.value
  }
  return defaults
}

let cached: { raw: string | null; defaults: ToolDefaults } | null = null

/** The store's remembered styles (read again only when what's stored changed). */
export function loadToolDefaults(): ToolDefaults {
  let raw: string | null = null
  try {
    raw = workspaceStorage.getItem(TOOL_DEFAULTS_KEY)
  } catch {
    return {}
  }
  if (cached && cached.raw === raw) return cached.defaults
  let defaults: ToolDefaults = {}
  try {
    defaults = sanitizeToolDefaults(raw === null ? null : JSON.parse(raw))
  } catch {
    defaults = {}
  }
  cached = { raw, defaults }
  return defaults
}

/**
 * The whole document is kept up to 64 kB, as JSON in UTF-8: past this many bytes no more styles are kept
 * (a tool's style can hold a long table of levels). Bytes, not characters: a level's label can be any text.
 */
export const MAX_DEFAULTS_BYTES = 60_000

/**
 * And each tool's style up to 32 kB (as JSON, UTF-8). Only the older Fibonacci tools (retracement, extension, time
 * zones), whose levels have no limit, get there, past some 250 levels: such a style isn't kept, and new drawings go
 * on starting in the one kept before.
 */
export const MAX_TOOL_DEFAULT_BYTES = 32 * 1024

/** A document's size as stored: JSON in UTF-8. */
export const jsonBytes = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length

/**
 * A stored or pulled document of styles (the settings' `drawing_defaults`) without a tool's style past
 * MAX_TOOL_DEFAULT_BYTES: one kept before that limit (a build that capped only the whole document) would make the
 * account refuse every settings change sent with it, so it's neither sent nor kept. Anything else as it is.
 */
export function withinToolDefaultLimit(raw: unknown): unknown {
  if (!isRecord(raw)) return raw
  const kept = Object.entries(raw).filter(([, value]) => jsonBytes(value) <= MAX_TOOL_DEFAULT_BYTES)
  return kept.length === Object.keys(raw).length ? raw : Object.fromEntries(kept)
}

function save(defaults: ToolDefaults): boolean {
  const text = JSON.stringify(defaults)
  if (new TextEncoder().encode(text).length > MAX_DEFAULTS_BYTES) return false
  try {
    workspaceStorage.setItem(TOOL_DEFAULTS_KEY, text)
    return true
  } catch {
    return false // storage unavailable: new drawings start in the built-in style
  }
}

/** What a new drawing of `kind` starts in: the remembered style, or null for the built-in one. */
export function toolDefaultFor(kind: DrawingKind): DrawingTemplatePayload | null {
  return loadToolDefaults()[kind] ?? null
}

/** `drawing` (just made, in the built-in style) in the style its tool remembers; as it was when there's none. */
export function styledWithToolDefault<T extends Drawing>(drawing: T): T {
  const remembered = toolDefaultFor(drawing.kind)
  return (remembered && applyDrawingTemplate(drawing, remembered)) || drawing
}

/** The style values of `drawing` as text, to tell whether an edit restyled it ('' when its kind keeps none). */
export function styleOf(drawing: Drawing): string {
  try {
    return JSON.stringify(extractDrawingSettings(drawing))
  } catch {
    return ''
  }
}

/**
 * Remembers `drawing`'s style as its tool's, for the drawings made from now on.
 * The built-in style forgets what was kept. Returns whether the stored styles changed:
 * not when the style is bigger than the limit (the one kept before stays).
 */
export function rememberToolStyle(drawing: Drawing): boolean {
  const payload = extractDrawingSettings(drawing)
  if (!payload) return false
  const defaults = loadToolDefaults()
  const factory = defaultTemplatePayload(drawing.kind)
  const kept = defaults[drawing.kind] ?? factory
  if (kept && templatePayloadsEqual(kept, payload)) return false
  const next: ToolDefaults = { ...defaults }
  if (factory && templatePayloadsEqual(factory, payload)) delete next[drawing.kind]
  else if (jsonBytes(payload) > MAX_TOOL_DEFAULT_BYTES) return false
  else next[drawing.kind] = payload
  return save(next)
}
