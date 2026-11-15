import type { SurfaceFrame } from '../../surface/types'
import type { ArrowMarkerDrawing } from '../types'
import { annotationTextRow } from './annotation-settings'
import {
  DEFAULT_FONT_SIZE,
  drawTextLines,
  hasPoint,
  inRect,
  layoutText,
  normalizeAnnotation,
  onePoint,
  screenPoint,
  type Rect,
  type TextLayout,
} from './annotation-shared'
import type { DrawingToolModule } from './types'

/** Half the marker's height, px. */
const SIZE = 13
/** Bullish green and bearish red, as the position tools paint profit and loss. */
export const ARROW_UP_COLOR = '#089981'
export const ARROW_DOWN_COLOR = '#f23645'
/** Gap between the arrow's tail and its label. */
const LABEL_GAP = 4
const LABEL_MAX_WIDTH = 220
const LABEL_MAX_LINES = 6

/** The marker's outline: tip on the point, tail away from it. */
export function markerPath(ctx: CanvasRenderingContext2D, x: number, tipY: number, up: boolean): void {
  const direction = up ? 1 : -1
  const halfWidth = SIZE * 0.62
  const stem = SIZE * 0.26
  const shoulder = tipY + direction * SIZE * 0.7
  const tail = tipY + direction * SIZE * 1.6
  ctx.beginPath()
  ctx.moveTo(x, tipY)
  ctx.lineTo(x - halfWidth, shoulder)
  ctx.lineTo(x - stem, shoulder)
  ctx.lineTo(x - stem, tail)
  ctx.lineTo(x + stem, tail)
  ctx.lineTo(x + stem, shoulder)
  ctx.lineTo(x + halfWidth, shoulder)
  ctx.closePath()
}

function markerHit(frame: SurfaceFrame, drawing: ArrowMarkerDrawing, x: number, y: number): boolean {
  const at = screenPoint(frame, drawing.point)
  const up = drawing.kind === 'arrow-marker-up'
  const near = up ? at.y - 3 : at.y - SIZE * 1.6 - 3
  const far = up ? at.y + SIZE * 1.6 + 3 : at.y + 3
  return Math.abs(x - at.x) <= SIZE * 0.62 + 3 && y >= near && y <= far
}

/** Whether its label shows: it has text, and Show label (on unless unticked). */
function showsLabel(drawing: ArrowMarkerDrawing): boolean {
  return drawing.showLabel !== false && typeof drawing.text === 'string' && drawing.text.trim() !== ''
}

function labelStyle(drawing: ArrowMarkerDrawing): { fontSize: number; bold: boolean; italic: boolean } {
  return { fontSize: drawing.fontSize ?? DEFAULT_FONT_SIZE, bold: drawing.bold === true, italic: drawing.italic === true }
}

/** Its label, centred past the tail: below an up arrow, above a down one. */
function labelBox(ctx: CanvasRenderingContext2D | null, frame: SurfaceFrame, drawing: ArrowMarkerDrawing): { rect: Rect; layout: TextLayout } {
  const layout = layoutText(ctx, drawing.text ?? '', labelStyle(drawing), LABEL_MAX_WIDTH, LABEL_MAX_LINES)
  const at = screenPoint(frame, drawing.point)
  const up = drawing.kind === 'arrow-marker-up'
  const top = up ? at.y + SIZE * 1.6 + LABEL_GAP : at.y - SIZE * 1.6 - LABEL_GAP - layout.height
  return { rect: { x: at.x - layout.width / 2, y: top, w: layout.width, h: layout.height }, layout }
}

function arrowMarker(kind: ArrowMarkerDrawing['kind']): DrawingToolModule<ArrowMarkerDrawing> {
  const up = kind === 'arrow-marker-up'
  return {
    kind,
    label: up ? 'Arrow Up' : 'Arrow Down',
    icon: up ? '<path d="M12 3.5L19.5 11.5H15.5V20.5H8.5V11.5H4.5Z"/>' : '<path d="M12 20.5L4.5 12.5H8.5V3.5H15.5V12.5H19.5Z"/>',
    ...onePoint<ArrowMarkerDrawing>(),

    create(base, point) {
      return { ...base, kind, point, lineColor: up ? ARROW_UP_COLOR : ARROW_DOWN_COLOR }
    },

    render(ctx, frame, drawing) {
      const at = screenPoint(frame, drawing.point)
      markerPath(ctx, at.x, at.y, up)
      ctx.fillStyle = drawing.lineColor
      ctx.fill()
      ctx.setLineDash([])
      ctx.lineWidth = 1
      ctx.lineJoin = 'round'
      ctx.stroke()
      if (!showsLabel(drawing)) return
      const { rect, layout } = labelBox(ctx, frame, drawing)
      drawTextLines(ctx, layout, rect.x, rect.y, rect.w, 'center', drawing.textColor ?? drawing.lineColor)
    },

    hitTest(drawing, frame, x, y) {
      return markerHit(frame, drawing, x, y) || (showsLabel(drawing) && inRect(x, y, labelBox(null, frame, drawing).rect))
    },

    isPersisted(value) {
      return hasPoint(value)
    },

    normalize: (drawing) => normalizeAnnotation(drawing, ['text', 'showLabel', 'textColor', 'fontSize', 'bold', 'italic']),

    // The usual arrow marks: the arrow's colour on Style; the label's
    // text and style, and Show label, on Text. Typed in the dialog only.
    settings: {
      style: [{ type: 'color', id: 'line', label: 'Arrow', color: 'lineColor', toolbar: true }],
      text: [
        { type: 'textStyle', id: 'text-style', label: 'Text', toolbar: ['color'] },
        annotationTextRow<ArrowMarkerDrawing>(),
        {
          type: 'checkbox',
          id: 'show-label',
          label: 'Show label',
          value: { get: (drawing) => drawing.showLabel !== false, set: (drawing, on) => { drawing.showLabel = on } },
        },
      ],
    },
  }
}

/** A bullish marker: an arrow pointing up at a point, its tail below. */
export const arrowMarkerUpTool = arrowMarker('arrow-marker-up')
/** A bearish marker: an arrow pointing down at a point, its tail above. */
export const arrowMarkerDownTool = arrowMarker('arrow-marker-down')
