import { formatFullTime } from '../../chart/scales'
import type { SurfaceFrame } from '../../surface/types'
import type { SignpostDrawing } from '../types'
import { annotationTextRow, annotationTextStyleRow } from './annotation-settings'
import {
  applyAnnotationPatch,
  BOX_PAD_X,
  BOX_PAD_Y,
  boxAnchor,
  defaultTextStyle,
  drawBox,
  drawTextLines,
  hasPoint,
  inRect,
  isFill,
  isTextStyle,
  lastFrame,
  layoutText,
  MARKER_HIT_RADIUS,
  normalizeAnnotation,
  onePoint,
  rememberFrame,
  screenPoint,
  SIGNPOST_EMOJIS,
  textHook,
  type Rect,
  type TextLayout,
} from './annotation-shared'
import { drawSegment, shiftPoint } from './shared'
import type { DrawingToolModule, SettingsCoordinates } from './types'

const MAX_WIDTH = 220
const MAX_LINES = 12
const DATE_STYLE = { fontSize: 11, bold: false, italic: false }
/** How much bigger than the text its emoji is drawn. */
const EMOJI_GROW = 6

interface SignLayout {
  box: Rect
  /** The emoji's line (null: none). */
  emoji: TextLayout | null
  /** The typed text's lines (null: none typed). */
  text: TextLayout | null
  date: TextLayout
}

/** Where its pole meets the sign: its vertical position % of the pane when
 *  it has one, else its point's price. */
function signAt(frame: SurfaceFrame, drawing: SignpostDrawing): { x: number; y: number } {
  const at = screenPoint(frame, drawing.point)
  if (drawing.position !== undefined) at.y = frame.plotHeight * (1 - drawing.position / 100)
  return at
}

/** The % of the pane `y` is at (0 the bottom, 100 the top), to 0.1. */
function positionAt(frame: SurfaceFrame, y: number): number {
  const percent = (1 - y / Math.max(1, frame.plotHeight)) * 100
  return Math.round(Math.max(0, Math.min(100, percent)) * 10) / 10
}

/** The sign: its left edge on the pole, its bottom where the pole ends; its
 *  emoji, then its text (if any), over the point's date. */
function sign(ctx: CanvasRenderingContext2D | null, frame: SurfaceFrame, drawing: SignpostDrawing): SignLayout {
  const emoji = drawing.emoji ? layoutText(ctx, drawing.emoji, { ...drawing, fontSize: drawing.fontSize + EMOJI_GROW }, MAX_WIDTH, 1) : null
  const text = drawing.text === '' ? null : layoutText(ctx, drawing.text, drawing, MAX_WIDTH, MAX_LINES)
  const date = layoutText(ctx, formatFullTime(drawing.point.time, frame.ts.intervalMs, frame.time), DATE_STYLE, MAX_WIDTH, 1)
  const at = signAt(frame, drawing)
  const w = Math.max(emoji?.width ?? 0, text?.width ?? 0, date.width) + BOX_PAD_X * 2
  const h = (emoji?.height ?? 0) + (text?.height ?? 0) + date.height + BOX_PAD_Y * 2
  return { box: { x: at.x, y: at.y - h, w, h }, emoji, text, date }
}

/** The Coordinates tab: `#1 (vertical position %, time)`, as the usual.
 *  One placed at a price reads the % it shows at now; setting the % pins it
 *  there. */
const signpostCoordinates: SettingsCoordinates<SignpostDrawing> = {
  labels: { price: 'vertical position %' },
  get(drawing) {
    const frame = lastFrame(drawing.id)
    const position = drawing.position ?? (frame ? positionAt(frame, frame.priceToY(drawing.point.price)) : 50)
    return [{ price: position, time: drawing.point.time }]
  },
  set(drawing, index, point) {
    if (index !== 0) return
    if (typeof point.time === 'number' && Number.isFinite(point.time)) drawing.point = { ...drawing.point, time: point.time }
    if (typeof point.price === 'number' && Number.isFinite(point.price)) drawing.position = Math.max(0, Math.min(100, point.price))
  },
}

const EMOJI_OPTIONS = [{ value: '', label: 'None' }, ...SIGNPOST_EMOJIS.map((emoji) => ({ value: emoji, label: emoji }))]

/** A pole from the bottom of the chart up to a point, topped by a sign with
 *  optional text and the point's date. */
export const signpostTool: DrawingToolModule<SignpostDrawing> = {
  kind: 'signpost',
  label: 'Signpost',
  icon: '<path d="M5.5 3.5V20.5"/><path d="M5.5 5.5H15.5L18.5 9 15.5 12.5H5.5"/>',
  ...onePoint<SignpostDrawing>(),

  create(base, point) {
    return { ...base, kind: 'signpost', point, ...defaultTextStyle(base), fillColor: base.lineColor, fillOpacity: 0.16 }
  },

  render(ctx, frame, drawing) {
    rememberFrame(drawing.id, frame)
    const at = signAt(frame, drawing)
    drawSegment(ctx, at.x, frame.plotHeight, at.x, at.y)
    const { box, emoji, text, date } = sign(ctx, frame, drawing)
    drawBox(ctx, box, 4, { color: frame.colors.bg, opacity: 0.9 }, false)
    drawBox(ctx, box, 4, { color: drawing.fillColor, opacity: drawing.fillOpacity }, true)
    let top = box.y + BOX_PAD_Y
    if (emoji) {
      drawTextLines(ctx, emoji, box.x + BOX_PAD_X, top, emoji.width, 'left', drawing.textColor)
      top += emoji.height
    }
    if (text) {
      drawTextLines(ctx, text, box.x + BOX_PAD_X, top, text.width, 'left', drawing.textColor)
      top += text.height
    }
    const alpha = ctx.globalAlpha
    ctx.globalAlpha = alpha * 0.7
    drawTextLines(ctx, date, box.x + BOX_PAD_X, top, date.width, 'left', drawing.textColor)
    ctx.globalAlpha = alpha
  },

  handles(drawing, frame) {
    return [{ ...signAt(frame, drawing), role: 'a' }]
  },

  /** One at a vertical position % keeps one: the handle sets it. */
  dragHandle(drawing, _original, role, point, _start, frame) {
    if (role !== 'a') return
    drawing.point = point
    const surface = lastFrame(drawing.id) ?? frame
    if (drawing.position !== undefined && surface) drawing.position = positionAt(surface, surface.priceToY(point.price))
  },

  move(drawing, original, deltaTime, deltaPrice) {
    drawing.point = shiftPoint(original.point, deltaTime, deltaPrice)
    const surface = lastFrame(drawing.id)
    if (original.position === undefined || !surface) return
    // As far on screen as the pointer went, measured where the sign is.
    const y = signAt(surface, original).y
    const price = surface.yToPrice(y)
    drawing.position = positionAt(surface, y + surface.priceToY(price + deltaPrice) - surface.priceToY(price))
  },

  hitTest(drawing, frame, x, y) {
    const at = signAt(frame, drawing)
    if (inRect(x, y, sign(null, frame, drawing).box)) return true
    return Math.abs(x - at.x) <= MARKER_HIT_RADIUS && y >= at.y - 2
  },

  applyStylePatch: applyAnnotationPatch,

  isPersisted(value) {
    return hasPoint(value) && isTextStyle(value) && isFill(value)
  },

  normalize: (drawing) => normalizeAnnotation(drawing, ['position', 'emoji']),

  text: textHook<SignpostDrawing>((drawing, frame) => {
    const { box, emoji } = sign(null, frame, drawing)
    const anchor = boxAnchor(box, drawing, 'left')
    return emoji ? { ...anchor, y: anchor.y + emoji.height } : anchor
  }, true),

  // The usual Signpost: its emoji and plate on Style, its text on Text,
  // and its point as a bar and a vertical position %.
  settings: {
    style: [
      {
        type: 'select',
        id: 'emoji',
        label: 'Emoji',
        value: {
          get: (drawing) => drawing.emoji ?? '',
          set: (drawing, value) => {
            if (value === '') delete drawing.emoji
            else drawing.emoji = String(value)
          },
        },
        options: EMOJI_OPTIONS,
      },
      { type: 'fill', id: 'background', label: 'Plate', toolbar: false },
      { type: 'color', id: 'line', label: 'Pole and border', color: 'lineColor' },
    ],
    text: [
      annotationTextStyleRow<SignpostDrawing>(['size']),
      annotationTextRow<SignpostDrawing>(),
    ],
    coordinates: signpostCoordinates,
  },
}

