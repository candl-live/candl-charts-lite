import type { SurfaceFrame } from '../../surface/types'
import type { NoteDrawing } from '../types'
import { annotationTextRow, annotationTextStyleRow, pinRow } from './annotation-settings'
import {
  anchorPoint,
  applyAnnotationPatch,
  BOX_PAD_X,
  BOX_PAD_Y,
  boxAnchor,
  boxAround,
  defaultTextStyle,
  drawBox,
  drawTextLines,
  hasPoint,
  isFill,
  isTextStyle,
  layoutText,
  normalizeAnnotation,
  onePoint,
  pinnableCoordinates,
  pinnableOnePoint,
  rememberFrame,
  textHook,
  type Rect,
  type TextLayout,
} from './annotation-shared'
import type { DrawingToolModule } from './types'

const MAX_WIDTH = 260
const MAX_LINES = 20
const PLACEHOLDER = 'Note'
/** The pin: its head's radius and how far above the point its centre sits. */
const PIN_RADIUS = 7
const PIN_RISE = 16
/** Gap between the pin and its card. */
const CARD_GAP = 10

/** The card the note's text shows in, to the right of the pin's head. */
function noteCard(ctx: CanvasRenderingContext2D | null, frame: SurfaceFrame, drawing: NoteDrawing): { box: Rect; layout: TextLayout } {
  const layout = layoutText(ctx, drawing.text === '' ? PLACEHOLDER : drawing.text, drawing, MAX_WIDTH, MAX_LINES)
  const at = anchorPoint(frame, drawing)
  const box = boxAround(layout, at.x + PIN_RADIUS + CARD_GAP, 0)
  box.y = at.y - PIN_RISE - box.h / 2
  return { box, layout }
}

/** A map pin at a point. Its text shows in a card while the pin is hovered
 *  or selected (as the usual note does), so the chart stays clear. */
export const noteTool: DrawingToolModule<NoteDrawing> = {
  kind: 'note',
  label: 'Note',
  icon: '<path d="M12 20.5c-3.5-3.9-6-7.1-6-10.2a6 6 0 0 1 12 0c0 3.1-2.5 6.3-6 10.2Z"/><circle cx="12" cy="10.3" r="2"/>',
  ...onePoint<NoteDrawing>(),
  ...pinnableOnePoint<NoteDrawing>(),

  create(base, point) {
    return { ...base, kind: 'note', point, ...defaultTextStyle(base), fillColor: base.lineColor, fillOpacity: 0.14 }
  },

  render(ctx, frame, drawing, context) {
    rememberFrame(drawing.id, frame)
    const at = anchorPoint(frame, drawing)
    const headY = at.y - PIN_RISE
    // The pin: a teardrop with its tip on the point and a dot in its head.
    ctx.beginPath()
    ctx.moveTo(at.x, at.y)
    ctx.quadraticCurveTo(at.x - PIN_RADIUS, at.y - 9, at.x - PIN_RADIUS, headY)
    ctx.arc(at.x, headY, PIN_RADIUS, Math.PI, 0, false)
    ctx.quadraticCurveTo(at.x + PIN_RADIUS, at.y - 9, at.x, at.y)
    ctx.closePath()
    ctx.fillStyle = drawing.lineColor
    ctx.fill()
    ctx.beginPath()
    ctx.arc(at.x, headY, 2.5, 0, Math.PI * 2)
    ctx.fillStyle = frame.colors.bg
    ctx.fill()
    if (!context.isHovered() && !context.isSelected()) return
    const { box, layout } = noteCard(ctx, frame, drawing)
    const background = drawing.background !== false
    const border = drawing.border !== false
    // Opaque under its tint, so the text reads over candles.
    if (background) drawBox(ctx, box, 6, { color: frame.colors.bg, opacity: 0.94 }, false)
    if (background || border) {
      if (drawing.borderColor !== undefined) ctx.strokeStyle = drawing.borderColor
      drawBox(ctx, box, 6, background ? { color: drawing.fillColor, opacity: drawing.fillOpacity } : null, border)
    }
    const alpha = ctx.globalAlpha
    if (drawing.text === '') ctx.globalAlpha = alpha * 0.5
    drawTextLines(ctx, layout, box.x + BOX_PAD_X, box.y + BOX_PAD_Y, layout.width, 'left', drawing.textColor)
    ctx.globalAlpha = alpha
  },

  /** The pin only: the card comes and goes with hovering it. */
  hitTest(drawing, frame, x, y) {
    const at = anchorPoint(frame, drawing)
    return Math.abs(x - at.x) <= PIN_RADIUS + 3 && y >= at.y - PIN_RISE - PIN_RADIUS - 3 && y <= at.y + 3
  },

  applyStylePatch: applyAnnotationPatch,

  isPersisted(value) {
    return hasPoint(value) && isTextStyle(value) && isFill(value)
  },

  normalize: (drawing) => normalizeAnnotation(drawing, ['background', 'border', 'borderColor', 'pinned']),

  text: textHook<NoteDrawing>((drawing, frame) => boxAnchor(noteCard(null, frame, drawing).box, drawing, 'left')),

  // The usual Note ("Pin"): the marker's colour on Style, the card on Text.
  settings: {
    style: [
      { type: 'color', id: 'line', label: 'Marker', color: 'lineColor', toolbar: true },
      pinRow<NoteDrawing>(),
    ],
    text: [
      annotationTextStyleRow<NoteDrawing>(['color', 'size', 'bold', 'italic']),
      annotationTextRow<NoteDrawing>(),
      {
        type: 'fill',
        id: 'background',
        label: 'Background',
        toggle: { get: (drawing) => drawing.background !== false, set: (drawing, on) => { drawing.background = on } },
        toolbar: false,
      },
      {
        type: 'color',
        id: 'border',
        label: 'Border',
        color: { get: (drawing) => drawing.borderColor ?? drawing.lineColor, set: (drawing, color) => { drawing.borderColor = color } },
        toggle: { get: (drawing) => drawing.border !== false, set: (drawing, on) => { drawing.border = on } },
      },
    ],
    coordinates: pinnableCoordinates<NoteDrawing>(),
  },
}
