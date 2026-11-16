import type { SurfaceFrame } from '../../surface/types'
import { THEMES } from '../../chart/themes'
import { cutUnits } from '../../core/text'
import {
  MAX_ANNOTATION_TEXT,
  type AnnotationTextStyle,
  type Drawing,
  type DrawingPoint,
  type DrawingStylePatch,
  type ScreenPin,
} from '../types'
import { applyFillPatch, isPoint, LINE_HIT_RADIUS, roundedRect, shiftPoint } from './shared'
import type { NewDrawingBase, TextEditAnchor, ToolHandle, ToolTextHook } from './types'
import { isColor } from '../../core/color'

// What the annotation tools (Text, Note, Callout, Comment, Price Label,
// Signpost, the arrow markers and Flag) share: their text style, laying text
// out in lines, and the one-point placement most of them use.

export const ANNOTATION_FONT_STACK = '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
export const DEFAULT_FONT_SIZE = 14
export const MIN_FONT_SIZE = 8
export const MAX_FONT_SIZE = 72
/** The sizes the editor toolbar steps through. */
export const FONT_SIZES = [10, 12, 14, 16, 20, 24, 28, 32, 40] as const
/** Padding inside a text box. */
export const BOX_PAD_X = 8
export const BOX_PAD_Y = 6

export type TextAlign = 'left' | 'center' | 'right'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** The text fields a new annotation starts with: typed in its line colour. */
export function defaultTextStyle(base: NewDrawingBase): AnnotationTextStyle {
  return { text: '', textColor: base.lineColor, fontSize: DEFAULT_FONT_SIZE, bold: false, italic: false }
}

/** The themes' own text colours (the dark ones share theirs). A text in one
 *  of them follows the theme, light on the dark charts and dark on the light
 *  one, until another colour is picked. */
const THEME_TEXT = new Set(Object.values(THEMES).map((colors) => colors.text.toUpperCase()))

/** `color` as drawn under a theme whose text colour is `themeText`. */
export function themedTextColor(color: string, themeText: string): string {
  return THEME_TEXT.has(color.toUpperCase()) ? themeText : color
}

/** `color` as drawn under the page's theme (the chrome's: a swatch or pill). */
export function themedTextColorForPage(color: string): string {
  if (typeof document === 'undefined') return color
  const theme = document.documentElement.dataset.theme as keyof typeof THEMES | undefined
  return themedTextColor(color, (theme && THEMES[theme] ? THEMES[theme] : THEMES.dark).text)
}

export function annotationFont(style: Pick<AnnotationTextStyle, 'fontSize' | 'bold' | 'italic'>): string {
  return `${style.italic ? 'italic ' : ''}${style.bold ? 700 : 400} ${style.fontSize}px ${ANNOTATION_FONT_STACK}`
}

export function lineHeightFor(fontSize: number): number {
  return Math.round(fontSize * 1.3)
}

/** Text capped to what an annotation keeps, never in the middle of a character (core/text.ts). */
export function capText(text: string): string {
  return cutUnits(text, MAX_ANNOTATION_TEXT)
}

/** Splits `text` into lines no wider than `maxWidth`: at its own newlines,
 *  then between words, and inside a word too long for a line. Past `maxLines`
 *  the last line kept ends in an ellipsis. */
export function wrapText(text: string, maxWidth: number, measure: (value: string) => number, maxLines: number): string[] {
  const lines: string[] = []
  // Past `maxLines` only the fact that there is more matters: the rest isn't laid out.
  const full = (): boolean => lines.length > maxLines
  for (const paragraph of text.split('\n')) {
    if (full()) break
    const words = paragraph.split(/ +/)
    let line = ''
    for (const raw of words) {
      if (full()) break
      let word = raw
      const joined = line === '' ? word : `${line} ${word}`
      if (measure(joined) <= maxWidth) {
        line = joined
        continue
      }
      if (line !== '') lines.push(line)
      line = ''
      // A word wider than a line breaks wherever it has to: the most of it
      // that fits, found by halving (a letter at a time is slow on a long one).
      while (word.length > 1 && !full() && measure(word) > maxWidth) {
        let fits = 1
        let over = word.length
        while (over - fits > 1) {
          const middle = (fits + over) >> 1
          if (measure(word.slice(0, middle)) > maxWidth) over = middle
          else fits = middle
        }
        lines.push(word.slice(0, fits))
        word = word.slice(fits)
      }
      line = word
    }
    lines.push(line)
  }
  if (lines.length <= maxLines) return lines
  const kept = lines.slice(0, maxLines)
  let last = kept[maxLines - 1]
  while (last.length > 0 && measure(`${last}…`) > maxWidth) last = last.slice(0, -1)
  kept[maxLines - 1] = `${last}…`
  return kept
}

export interface TextLayout {
  lines: string[]
  /** The widest line. */
  width: number
  height: number
  lineHeight: number
  font: string
  /** Measured on a canvas (not estimated from the letter count). */
  measured?: boolean
}

/**
 * Sizes measured while rendering, by text and font. Hit-testing has no canvas
 * to measure with, so it reads them here (positions aren't cached: they move
 * with the chart). Never-rendered text falls back to an estimate.
 */
const layoutCache = new Map<string, TextLayout>()

/** How many layouts are kept: past it the ones used longest ago go first. */
const LAYOUTS_KEPT = 1000

function keepLayout(key: string, layout: TextLayout): void {
  // Set afresh, so the map's order is the order they were last used in.
  layoutCache.delete(key)
  layoutCache.set(key, layout)
  if (layoutCache.size > LAYOUTS_KEPT) {
    for (const oldest of layoutCache.keys()) {
      layoutCache.delete(oldest)
      if (layoutCache.size <= LAYOUTS_KEPT) break
    }
  }
}

/** Lays `text` out in `style`'s font: measured with `ctx`, or (no ctx) as
 *  last rendered, else estimated. */
export function layoutText(
  ctx: CanvasRenderingContext2D | null,
  text: string,
  style: Pick<AnnotationTextStyle, 'fontSize' | 'bold' | 'italic'>,
  maxWidth: number,
  maxLines: number,
): TextLayout {
  const font = annotationFont(style)
  const key = `${font}|${maxWidth}|${maxLines}|${text}`
  // A real canvas measures the same text in the same font the same every
  // frame, so what it measured once is read back (a stand-in without a canvas
  // of its own measures afresh: its numbers are its own).
  const cached = !ctx || typeof ctx.canvas === 'object' ? layoutCache.get(key) : undefined
  if (cached && (!ctx || cached.measured)) {
    if (ctx) {
      ctx.font = font
      keepLayout(key, cached)
    }
    return cached
  }
  let measure: (value: string) => number
  if (ctx) {
    ctx.font = font
    measure = (value) => ctx.measureText(value).width
  } else {
    measure = (value) => value.length * style.fontSize * 0.6
  }
  const lines = wrapText(text, maxWidth, measure, maxLines)
  const lineHeight = lineHeightFor(style.fontSize)
  const layout = {
    lines,
    width: Math.ceil(Math.max(0, ...lines.map(measure))),
    height: lines.length * lineHeight,
    lineHeight,
    font,
    measured: ctx !== null,
  }
  if (ctx) keepLayout(key, layout)
  return layout
}

/** Paints laid-out lines in the box whose top-left is (left, top) and whose
 *  inner width is `width`, aligned within it. */
export function drawTextLines(
  ctx: CanvasRenderingContext2D,
  layout: TextLayout,
  left: number,
  top: number,
  width: number,
  align: TextAlign,
  color: string,
): void {
  ctx.font = layout.font
  ctx.fillStyle = color
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  const x = align === 'left' ? left : align === 'center' ? left + width / 2 : left + width
  for (let index = 0; index < layout.lines.length; index += 1) {
    ctx.fillText(layout.lines[index], x, top + layout.lineHeight * (index + 0.5))
  }
}

/** Fills and strokes a rounded box: background at `fillOpacity` (of the
 *  drawing's own opacity), border in the context's stroke style. */
export function drawBox(
  ctx: CanvasRenderingContext2D,
  box: Rect,
  radius: number,
  fill: { color: string; opacity: number } | null,
  border: boolean,
): void {
  const alpha = ctx.globalAlpha
  roundedRect(ctx, box.x, box.y, box.w, box.h, radius)
  if (fill && fill.opacity > 0) {
    ctx.fillStyle = fill.color
    ctx.globalAlpha = alpha * fill.opacity
    ctx.fill()
    ctx.globalAlpha = alpha
  }
  if (border) {
    ctx.setLineDash([])
    ctx.lineWidth = 1
    ctx.stroke()
  }
}

export function inRect(x: number, y: number, rect: Rect, tolerance = 2): boolean {
  return x >= rect.x - tolerance && x <= rect.x + rect.w + tolerance
    && y >= rect.y - tolerance && y <= rect.y + rect.h + tolerance
}

/** A text box's rect around a layout, padding included, with its top-left at (x, y). */
export function boxAround(layout: TextLayout, x: number, y: number, minWidth = 0): Rect {
  return { x, y, w: Math.max(minWidth, layout.width) + BOX_PAD_X * 2, h: layout.height + BOX_PAD_Y * 2 }
}

export function screenPoint(frame: SurfaceFrame, point: DrawingPoint): { x: number; y: number } {
  return { x: frame.timeToX(point.time), y: frame.priceToY(point.price) }
}

/** The inline editor over a text box's text (inside its padding). */
export function boxAnchor(box: Rect, style: AnnotationTextStyle, align: TextAlign, minWidth = 120): TextEditAnchor {
  return {
    x: box.x + BOX_PAD_X,
    y: box.y + BOX_PAD_Y,
    font: annotationFont(style),
    color: themedTextColorForPage(style.textColor),
    align,
    minWidth: Math.max(minWidth, box.w - BOX_PAD_X * 2),
  }
}

/** The text hook for tools that keep their text in `text`. */
export function textHook<D extends Drawing & AnnotationTextStyle>(
  anchor: (drawing: D, frame: SurfaceFrame) => TextEditAnchor,
  optional = false,
): ToolTextHook<D> {
  return {
    get: (drawing) => drawing.text,
    set(drawing, text) {
      drawing.text = capText(text)
    },
    anchor,
    optional,
  }
}

/** The text style fields of a style patch. */
export function applyTextStylePatch(drawing: AnnotationTextStyle, patch: DrawingStylePatch): void {
  if (patch.textColor !== undefined) drawing.textColor = patch.textColor
  if (patch.fontSize !== undefined && Number.isFinite(patch.fontSize)) {
    drawing.fontSize = Math.max(MIN_FONT_SIZE, Math.min(MAX_FONT_SIZE, Math.round(patch.fontSize)))
  }
  if (patch.bold !== undefined) drawing.bold = patch.bold
  if (patch.italic !== undefined) drawing.italic = patch.italic
}

/** Text style and (for tools with a background) fill fields of a style patch. */
export function applyAnnotationPatch(drawing: AnnotationTextStyle & Partial<{ fillColor: string; fillOpacity: number }>, patch: DrawingStylePatch): void {
  applyTextStylePatch(drawing, patch)
  if (drawing.fillColor !== undefined && drawing.fillOpacity !== undefined) {
    applyFillPatch(drawing as { fillColor: string; fillOpacity: number }, patch)
  }
}

export function isTextStyle(value: Record<string, unknown>): boolean {
  return typeof value.text === 'string' && value.text.length <= MAX_ANNOTATION_TEXT
    && isColor(value.textColor)
    && typeof value.fontSize === 'number' && Number.isFinite(value.fontSize)
    && value.fontSize >= MIN_FONT_SIZE && value.fontSize <= MAX_FONT_SIZE
    && typeof value.bold === 'boolean'
    && typeof value.italic === 'boolean'
}

export function isFill(value: Record<string, unknown>): boolean {
  return isColor(value.fillColor)
    && typeof value.fillOpacity === 'number' && Number.isFinite(value.fillOpacity)
}

/** The parts of a module every one-point annotation shares: it's placed by
 *  one press, its one handle is its point, and moving it moves the point. */
export function onePoint<D extends { point: DrawingPoint }>(): {
  placement: 'press'
  updateDraft(drawing: D, point: DrawingPoint): void
  hasSize(): boolean
  handles(drawing: D, frame: SurfaceFrame): ToolHandle[]
  dragHandle(drawing: D, original: D, role: string, point: DrawingPoint): void
  move(drawing: D, original: D, deltaTime: number, deltaPrice: number): void
} {
  return {
    placement: 'press',
    updateDraft(drawing, point) {
      drawing.point = point
    },
    hasSize() {
      return true
    },
    handles(drawing, frame) {
      return [{ ...screenPoint(frame, drawing.point), role: 'a' }]
    },
    dragHandle(drawing, _original, role, point) {
      if (role === 'a') drawing.point = point
    },
    move(drawing, original, deltaTime, deltaPrice) {
      drawing.point = shiftPoint(original.point, deltaTime, deltaPrice)
    },
  }
}

export function hasPoint(value: Record<string, unknown>): boolean {
  return isPoint(value.point)
}

/** How near (px) a press must land to a marker's pole or leader to pick it. */
export const MARKER_HIT_RADIUS = Math.max(6, LINE_HIT_RADIUS - 2)

// ----- the settings dialogs' extras -------------------------------------------------

/**
 * The frame each drawing was last drawn in, by id. Moving a drawing pinned to
 * the screen, pinning one and a Signpost's vertical position all convert
 * between the chart's price and time and the screen, and neither `move` nor a
 * settings field is handed a frame: the last one it was drawn in (its own
 * pane's) stands in. A drawing has always been drawn before it can be edited.
 */
const lastFrames = new Map<string, SurfaceFrame>()

/** How many drawings' frames are kept: past it the ones drawn longest ago go first. */
const FRAMES_KEPT = 2000

export function rememberFrame(id: string, frame: SurfaceFrame): void {
  if (lastFrames.get(id) === frame) return
  // Set afresh, so the map's order is the order they were last drawn in.
  lastFrames.delete(id)
  lastFrames.set(id, frame)
  if (lastFrames.size > FRAMES_KEPT) {
    for (const oldest of lastFrames.keys()) {
      lastFrames.delete(oldest)
      if (lastFrames.size <= FRAMES_KEPT) break
    }
  }
}

/** Drops the frames kept for `ids`: their chart has closed. */
export function forgetFrames(ids: Iterable<string>): void {
  for (const id of ids) lastFrames.delete(id)
}

export function lastFrame(id: string): SurfaceFrame | null {
  return lastFrames.get(id) ?? null
}

export function isScreenPin(value: unknown): value is ScreenPin {
  if (value === null || typeof value !== 'object') return false
  const pin = value as Record<string, unknown>
  return typeof pin.x === 'number' && Number.isFinite(pin.x) && typeof pin.y === 'number' && Number.isFinite(pin.y)
}

interface Pinnable {
  id: string
  point: DrawingPoint
  pinned?: ScreenPin
}

/** Where a one-point annotation sits on screen: its pin (fractions of the
 *  pane) when it's pinned to the screen, else its point. */
export function anchorPoint(frame: SurfaceFrame, drawing: { point: DrawingPoint; pinned?: ScreenPin }): { x: number; y: number } {
  if (isScreenPin(drawing.pinned)) return { x: drawing.pinned.x * frame.plotWidth, y: drawing.pinned.y * frame.plotHeight }
  return screenPoint(frame, drawing.point)
}

function clampFraction(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function pinAt(frame: SurfaceFrame, x: number, y: number): ScreenPin {
  return { x: clampFraction(x / Math.max(1, frame.plotWidth)), y: clampFraction(y / Math.max(1, frame.plotHeight)) }
}

/**
 * Pins the drawing to the screen where it shows now (`on`), or anchors it
 * back to the price and time under its pin. Needs the frame it was last drawn
 * in; without one nothing changes.
 */
export function setPinned(drawing: Pinnable, on: boolean, frame = lastFrame(drawing.id)): void {
  if (on === isScreenPin(drawing.pinned) || !frame) return
  if (on) {
    const at = screenPoint(frame, drawing.point)
    drawing.pinned = pinAt(frame, at.x, at.y)
    return
  }
  const at = anchorPoint(frame, drawing)
  drawing.point = { time: frame.xToTime(at.x), price: frame.yToPrice(at.y) }
  delete drawing.pinned
}

/**
 * The parts of onePoint() a pinnable annotation (Text, Note) overrides: its
 * handle is wherever it shows, and dragging or moving a pinned one moves its
 * pin as far on screen as the pointer went (its point stays put).
 */
export function pinnableOnePoint<D extends Pinnable>(): {
  handles(drawing: D, frame: SurfaceFrame): ToolHandle[]
  dragHandle(drawing: D, original: D, role: string, point: DrawingPoint, start: DrawingPoint, frame?: SurfaceFrame): void
  move(drawing: D, original: D, deltaTime: number, deltaPrice: number): void
} {
  return {
    handles(drawing, frame) {
      return [{ ...anchorPoint(frame, drawing), role: 'a' }]
    },
    dragHandle(drawing, original, role, point, _start, frame) {
      if (role !== 'a') return
      const surface = lastFrame(drawing.id) ?? frame
      if (isScreenPin(original.pinned) && surface) {
        drawing.pinned = pinAt(surface, surface.timeToX(point.time), surface.priceToY(point.price))
      } else drawing.point = point
    },
    move(drawing, original, deltaTime, deltaPrice) {
      const surface = lastFrame(drawing.id)
      if (!isScreenPin(original.pinned) || !surface) {
        drawing.point = shiftPoint(original.point, deltaTime, deltaPrice)
        return
      }
      // The pointer's travel on screen, measured where the drawing shows.
      const at = anchorPoint(surface, original)
      const time = surface.xToTime(at.x)
      const price = surface.yToPrice(at.y)
      const dx = surface.timeToX(time + deltaTime) - surface.timeToX(time)
      const dy = surface.priceToY(price + deltaPrice) - surface.priceToY(price)
      drawing.pinned = pinAt(surface, at.x + dx, at.y + dy)
    },
  }
}

/** The Coordinates tab of a pinnable annotation: a pinned one's point is the
 *  price and time under its pin (moving it moves the pin). */
export function pinnableCoordinates<D extends Pinnable>(): {
  get(drawing: D): Array<{ time: number; price: number }>
  set(drawing: D, index: number, point: { time?: number; price?: number }): void
} {
  const pointOf = (drawing: D): DrawingPoint => {
    const frame = lastFrame(drawing.id)
    if (!isScreenPin(drawing.pinned) || !frame) return { ...drawing.point }
    const at = anchorPoint(frame, drawing)
    return { time: frame.xToTime(at.x), price: frame.yToPrice(at.y) }
  }
  return {
    get: (drawing) => [pointOf(drawing)],
    set(drawing, index, point) {
      if (index !== 0) return
      const next = pointOf(drawing)
      if (typeof point.time === 'number' && Number.isFinite(point.time)) next.time = point.time
      if (typeof point.price === 'number' && Number.isFinite(point.price)) next.price = point.price
      const frame = lastFrame(drawing.id)
      if (isScreenPin(drawing.pinned) && frame) drawing.pinned = pinAt(frame, frame.timeToX(next.time), frame.priceToY(next.price))
      else drawing.point = next
    },
  }
}

/** A wrapping annotation's text width: its wrap width while it wraps, else
 *  the tool's own maximum. */
export function wrapWidthOf(drawing: { wrap?: boolean; wrapWidth?: number }, maxWidth: number, defaultWidth: number): number {
  if (drawing.wrap !== true) return maxWidth
  return typeof drawing.wrapWidth === 'number' && Number.isFinite(drawing.wrapWidth) ? drawing.wrapWidth : defaultWidth
}

/** The emoji a Signpost can show (the usual emoji picker, cut down). */
export const SIGNPOST_EMOJIS = ['🚀', '📈', '📉', '💡', '⚠️', '⭐', '🔥', '🎯', '💰', '✅', '❌', '❓'] as const

const isColorValue = (value: unknown): boolean => isColor(value)
const isFiniteIn = (value: unknown, min: number, max: number): boolean => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max

const isBoolean = (value: unknown): boolean => typeof value === 'boolean'

/** What each optional extra must be to be kept. */
const EXTRA_CHECKS = {
  background: isBoolean,
  border: isBoolean,
  wrap: isBoolean,
  showLabel: isBoolean,
  bold: isBoolean,
  italic: isBoolean,
  borderColor: isColorValue,
  textColor: isColorValue,
  wrapWidth: (value: unknown) => isFiniteIn(value, 40, 2000),
  fontSize: (value: unknown) => isFiniteIn(value, MIN_FONT_SIZE, MAX_FONT_SIZE),
  fillOpacity: (value: unknown) => isFiniteIn(value, 0, 1),
  position: (value: unknown) => isFiniteIn(value, 0, 100),
  emoji: (value: unknown) => typeof value === 'string' && (value === '' || (SIGNPOST_EMOJIS as readonly string[]).includes(value)),
  pinned: (value: unknown) => isScreenPin(value) && isFiniteIn(value.x, 0, 1) && isFiniteIn(value.y, 0, 1),
  text: (value: unknown) => typeof value === 'string',
} satisfies Record<string, (value: unknown) => boolean>

export type AnnotationExtra = keyof typeof EXTRA_CHECKS

/**
 * Drops the optional settings extras `keys` a stored annotation has that
 * don't fit (wrong type, out of range), so a bad value costs that setting,
 * not the drawing; an optional text is capped. Each annotation tool's
 * `normalize` names its own optional fields (never one isPersisted requires).
 */
export function normalizeAnnotation<D extends Drawing>(drawing: D, keys: readonly AnnotationExtra[]): D {
  const record = drawing as unknown as Record<string, unknown>
  for (const key of keys) {
    if (!(key in record)) continue
    if (!EXTRA_CHECKS[key](record[key])) delete record[key]
    else if (key === 'text') record.text = capText(record.text as string)
  }
  return drawing
}
