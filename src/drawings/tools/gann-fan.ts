import type { SurfaceFrame } from '../../surface/types'
import type { DrawingLevel, DrawingLineStyle, GannFanDrawing } from '../types'
import {
  dragTwoPoint,
  isTwoPointPersisted,
  LABEL_FONT,
  moveTwoPoint,
  rayDistance,
  rayEnd,
  toScreen,
  twoPointHandles,
  type ScreenPoint,
} from './line-shared'
import {
  dropInvalid,
  fillPolygon,
  inRange,
  isBoolean,
  isLevelList,
  levelsField,
  onUnlessOff,
  strokeStyled,
  transparencyRow,
} from './line-settings'
import { LINE_HIT_RADIUS, pointsDistance } from './shared'
import type { DrawingToolModule } from './types'

// ----- the settings dialog's nine angles -------------------------------------------

/** The usual nine angles in its table's order, each with the colour the default
 *  drew it in (1×3 and 3×1, which aren't drawn by default, start off). */
const GANN_FAN_TABLE: ReadonlyArray<{ label: string; ratio: number; color: string | null; on: boolean }> = [
  { label: '1×8', ratio: 1 / 8, color: '#787b86', on: true },
  { label: '1×4', ratio: 1 / 4, color: '#3f7bd8', on: true },
  { label: '1×3', ratio: 1 / 3, color: '#4caf50', on: false },
  { label: '1×2', ratio: 1 / 2, color: '#00bcd4', on: true },
  { label: '1×1', ratio: 1, color: null, on: true },
  { label: '2×1', ratio: 2, color: '#ff9800', on: true },
  { label: '3×1', ratio: 3, color: '#e91e63', on: false },
  { label: '4×1', ratio: 4, color: '#f23645', on: true },
  { label: '8×1', ratio: 8, color: '#9c27b0', on: true },
]

/** The fill's transparency when Background is first turned on. */
export const GANN_FAN_TRANSPARENCY = 80

/** The table an untouched fan reads as: what always drawn. A level's value
 *  is its ratio (price units per time unit), shown by its label. */
export function defaultGannFanLevels(drawing: GannFanDrawing): DrawingLevel[] {
  return GANN_FAN_TABLE.map(({ label, ratio, color, on }) => ({
    on, value: ratio, color: color ?? drawing.lineColor, width: drawing.lineWidth, style: drawing.lineStyle, label,
  }))
}

/** The on angles' directions from a, flattest first. */
export function gannFanLevelRays(drawing: GannFanDrawing, a: ScreenPoint, b: ScreenPoint): Array<{ level: DrawingLevel; dx: number; dy: number }> {
  const levels = Array.isArray(drawing.gannLevels) ? drawing.gannLevels : defaultGannFanLevels(drawing)
  const run = b.x - a.x
  const rise = b.y - a.y
  return levels
    .filter((level) => level.on && Number.isFinite(level.value) && level.value > 0)
    .sort((p, q) => p.value - q.value)
    .map((level) => ({ level, dx: run, dy: rise * level.value }))
}

/** An angle's name a little way along it, where it's still on the plot. */
function drawRayLabel(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, a: ScreenPoint, end: ScreenPoint, dx: number, label: string, color: string): void {
  const reach = Math.hypot(end.x - a.x, end.y - a.y)
  const along = Math.min(reach, 0.4 * Math.min(frame.plotWidth, frame.plotHeight)) / reach
  const x = a.x + (end.x - a.x) * along
  const y = a.y + (end.y - a.y) * along
  if (x < 2 || x > frame.plotWidth - 24 || y < 12 || y > frame.plotHeight - 4) return
  ctx.fillStyle = color
  ctx.textAlign = dx >= 0 ? 'left' : 'right'
  ctx.fillText(label, x + (dx >= 0 ? 4 : -4), y - 4)
}

/** The fan as its settings have it: fills between neighbouring angles, each
 *  angle in its own style, and their names. */
function drawLeveledFan(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, drawing: GannFanDrawing, a: ScreenPoint, b: ScreenPoint): void {
  const rays = gannFanLevelRays(drawing, a, b).filter((ray) => Math.hypot(ray.dx, ray.dy) >= 1e-6)
  if (drawing.background === true) {
    const alpha = drawing.lineOpacity * (1 - (drawing.transparency ?? GANN_FAN_TRANSPARENCY) / 100)
    // Far enough out that the wedge's outer side is off the plot (the angles
    // all lie in one quadrant, so each wedge is under 90°).
    const far = (dx: number, dy: number): ScreenPoint => {
      const scale = (4 * (frame.plotWidth + frame.plotHeight)) / Math.hypot(dx, dy)
      return { x: a.x + dx * scale, y: a.y + dy * scale }
    }
    for (let index = 1; index < rays.length; index += 1) {
      const near = rays[index - 1]
      const outer = rays[index]
      fillPolygon(ctx, [a, far(near.dx, near.dy), far(outer.dx, outer.dy)], outer.level.color, alpha)
    }
  }
  ctx.font = LABEL_FONT
  ctx.textBaseline = 'bottom'
  for (const { level, dx, dy } of rays) {
    const end = rayEnd(frame, a, dx, dy)
    strokeStyled(ctx, a, end, level.color, level.width ?? drawing.lineWidth, level.style ?? drawing.lineStyle)
    if (drawing.labels !== false) drawRayLabel(ctx, frame, a, end, dx, level.label ?? String(level.value), level.color)
  }
}

type F = GannFanDrawing

/** Changes every stored level's `key` too (the toolbar's width and style apply
 *  to the whole fan, as the usual do). */
function setOnLevels<K extends 'width' | 'style'>(drawing: F, key: K, value: DrawingLevel[K]): void {
  if (Array.isArray(drawing.gannLevels)) drawing.gannLevels = drawing.gannLevels.map((level) => ({ ...level, [key]: value }))
}

export const gannFanTool: DrawingToolModule<GannFanDrawing> = {
  kind: 'gann-fan',
  label: 'Gann Fan',
  icon: '<g opacity="0.6"><path d="M7.31 17.65L20.5 11.5M7.46 18.11L20.5 15.5M6.35 16.69L12.5 3.5M5.89 16.54L8.5 3.5"/></g><path d="M6.91 17.09L17.09 6.91"/><circle cx="5.5" cy="18.5" r="2"/><circle cx="18.5" cy="5.5" r="2"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'gann-fan', a: point, b: { ...point } }
  },

  updateDraft(drawing, point) {
    drawing.b = point
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  // Unset, the fan is its table's defaults, as the dialog shows them: a first edit changes only itself.
  render(ctx, frame, drawing) {
    drawLeveledFan(ctx, frame, drawing, toScreen(frame, drawing.a), toScreen(frame, drawing.b))
  },

  handles: twoPointHandles,

  dragHandle(drawing, _original, role, point) {
    dragTwoPoint(drawing, role, point)
  },

  move: moveTwoPoint,

  hitTest(drawing, frame, x, y) {
    const a = toScreen(frame, drawing.a)
    const b = toScreen(frame, drawing.b)
    const rays = gannFanLevelRays(drawing, a, b)
    return rays.some((ray) => Math.hypot(ray.dx, ray.dy) >= 1e-6 && rayDistance(x, y, a, ray.dx, ray.dy) <= LINE_HIT_RADIUS)
  },

  isPersisted: isTwoPointPersisted,

  normalize(drawing) {
    return dropInvalid(drawing, { gannLevels: isLevelList, background: isBoolean, transparency: inRange(0, 100), labels: isBoolean })
  },

  // The usual Gann fan: the nine angles, Background, Labels. Its toolbar's
  // colour and width are the Line row's: the colour is the 1×1's until the
  // table is edited; width and style apply to every angle.
  settings: {
    style: [
      {
        type: 'line', id: 'line', label: 'Line', toolbar: ['color', 'width'],
        fields: {
          color: {
            get: (drawing) => drawing.lineColor,
            set: (drawing, value) => {
              drawing.lineColor = value
              if (Array.isArray(drawing.gannLevels)) {
                drawing.gannLevels = drawing.gannLevels.map((level) => (level.label === '1×1' ? { ...level, color: value } : level))
              }
            },
          },
          width: { get: (drawing) => drawing.lineWidth, set: (drawing, value) => { drawing.lineWidth = value; setOnLevels(drawing, 'width', value) } },
          style: { get: (drawing) => drawing.lineStyle, set: (drawing, value: DrawingLineStyle) => { drawing.lineStyle = value; setOnLevels(drawing, 'style', value) } },
          opacity: { get: (drawing) => drawing.lineOpacity, set: (drawing, value) => { drawing.lineOpacity = value } },
        },
      },
      {
        type: 'levels', id: 'levels', label: 'Levels', editableValues: false, width: true, style: true,
        value: levelsField<F>('gannLevels', defaultGannFanLevels),
      },
      { type: 'checkbox', id: 'background', label: 'Background', value: 'background' },
      transparencyRow<F>('transparency', 'Background transparency', 'transparency', GANN_FAN_TRANSPARENCY),
      { type: 'checkbox', id: 'labels', label: 'Labels', value: onUnlessOff<F>('labels') },
    ],
  },
}
