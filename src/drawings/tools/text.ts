import type { SurfaceFrame } from '../../surface/types'
import { THEMES } from '../../chart/themes'
import type { TextDrawing } from '../types'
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
  inRect,
  isFill,
  isTextStyle,
  layoutText,
  normalizeAnnotation,
  onePoint,
  pinnableCoordinates,
  pinnableOnePoint,
  rememberFrame,
  textHook,
  themedTextColor,
  wrapWidthOf,
  type Rect,
  type TextLayout,
} from './annotation-shared'
import { DEFAULT_WRAP_WIDTH } from './settings-kit'
import type { DrawingToolModule } from './types'

const MAX_WIDTH = 400
const MAX_LINES = 40
const PLACEHOLDER = 'Text'

/** Its laid-out text and box: the point (or its pin) is the box's top-left
 *  corner. Wrapping, the box is as wide as the wrap. */
function textBox(ctx: CanvasRenderingContext2D | null, frame: SurfaceFrame, drawing: TextDrawing): { box: Rect; layout: TextLayout } {
  const width = wrapWidthOf(drawing, MAX_WIDTH, DEFAULT_WRAP_WIDTH)
  const layout = layoutText(ctx, drawing.text === '' ? PLACEHOLDER : drawing.text, drawing, width, MAX_LINES)
  const at = anchorPoint(frame, drawing)
  return { box: boxAround(layout, at.x, at.y, drawing.wrap === true ? width : 0), layout }
}

/** Background and border: each its own setting, else both `boxed`. */
const hasBackground = (drawing: TextDrawing): boolean => drawing.background ?? drawing.boxed
const hasBorder = (drawing: TextDrawing): boolean => drawing.border ?? drawing.boxed

/** Text at a point, left-aligned, its box's background and border optional. */
export const textTool: DrawingToolModule<TextDrawing> = {
  kind: 'text',
  label: 'Text',
  icon: '<path d="M4.5 4.5H20.5M12.5 4.5V20.5M4.5 4.5V7.5M20.5 4.5V7.5M9.5 20.5H15.5"/>',
  ...onePoint<TextDrawing>(),
  ...pinnableOnePoint<TextDrawing>(),

  // Typed in the theme's text colour: it sits straight on the candles, where
  // the line blue reads poorly. It follows the theme until another is picked.
  create(base, point, context) {
    const textColor = context?.frame?.colors.text ?? THEMES.dark.text
    return { ...base, kind: 'text', point, ...defaultTextStyle(base), textColor, boxed: false, fillColor: base.lineColor, fillOpacity: 0.12 }
  },

  render(ctx, frame, drawing, context) {
    rememberFrame(drawing.id, frame)
    const { box, layout } = textBox(ctx, frame, drawing)
    const background = hasBackground(drawing)
    const border = hasBorder(drawing)
    if (background || border) {
      drawBox(ctx, box, 4, background ? { color: drawing.fillColor, opacity: drawing.fillOpacity } : null, border)
    }
    if (!border && context.isSelected()) {
      // Borderless text shows its extent while selected.
      ctx.save()
      ctx.globalAlpha *= 0.5
      drawBox(ctx, box, 4, null, true)
      ctx.restore()
    }
    const alpha = ctx.globalAlpha
    if (drawing.text === '') ctx.globalAlpha = alpha * 0.5
    drawTextLines(ctx, layout, box.x + BOX_PAD_X, box.y + BOX_PAD_Y, layout.width, 'left', themedTextColor(drawing.textColor, frame.colors.text))
    ctx.globalAlpha = alpha
  },

  hitTest(drawing, frame, x, y) {
    return inRect(x, y, textBox(null, frame, drawing).box)
  },

  applyStylePatch(drawing, patch) {
    applyAnnotationPatch(drawing, patch)
    if (patch.boxed !== undefined) drawing.boxed = patch.boxed
  },

  isPersisted(value) {
    return hasPoint(value) && isTextStyle(value) && isFill(value) && typeof value.boxed === 'boolean'
  },

  normalize: (drawing) => normalizeAnnotation(drawing, ['background', 'border', 'wrap', 'wrapWidth', 'pinned']),

  text: textHook<TextDrawing>((drawing, frame) => boxAnchor(textBox(null, frame, drawing).box, drawing, 'left')),

  // The usual Text: no Style tab; everything is on the Text tab.
  settings: {
    style: [],
    text: [
      annotationTextStyleRow<TextDrawing>(['color', 'size', 'bold', 'italic'], true),
      annotationTextRow<TextDrawing>(),
      {
        type: 'fill',
        id: 'background',
        label: 'Background',
        toggle: { get: hasBackground, set: (drawing, on) => { drawing.background = on } },
        toolbar: false,
      },
      {
        type: 'color',
        id: 'line',
        label: 'Border',
        color: 'lineColor',
        toggle: { get: hasBorder, set: (drawing, on) => { drawing.border = on } },
      },
      pinRow<TextDrawing>(),
    ],
    coordinates: pinnableCoordinates<TextDrawing>(),
  },
}
