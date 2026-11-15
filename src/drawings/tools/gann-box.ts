import type { SurfaceFrame } from '../../surface/types'
import type { DrawingLevel, DrawingLineStyle, GannBoxDrawing } from '../types'
import { dragTwoPoint, isTwoPointPersisted, LABEL_FONT, moveTwoPoint, toScreen, twoPointHandles } from './line-shared'
import {
  dropInvalid,
  fillPolygon,
  formatLevel,
  inRange,
  isBoolean,
  isColorString,
  isLevelList,
  levelsField,
  onUnlessOff,
  strokeStyled,
  transparencyRow,
  withDefault,
} from './line-settings'
import { drawSegment, LINE_HIT_RADIUS, pointsDistance } from './shared'
import type { DrawingToolModule } from './types'

/** Where the box is divided, as fractions of its width and of its height. */
export const GANN_BOX_RATIOS: readonly number[] = [0.25, 0.382, 0.5, 0.618, 0.75]

/** The box a–b on screen and its dividing lines' x's and y's. */
export function gannBoxGeometry(drawing: GannBoxDrawing, frame: SurfaceFrame) {
  const a = toScreen(frame, drawing.a)
  const b = toScreen(frame, drawing.b)
  const left = Math.min(a.x, b.x)
  const right = Math.max(a.x, b.x)
  const top = Math.min(a.y, b.y)
  const bottom = Math.max(a.y, b.y)
  return {
    left,
    right,
    top,
    bottom,
    xs: GANN_BOX_RATIOS.map((ratio) => left + (right - left) * ratio),
    ys: GANN_BOX_RATIOS.map((ratio) => top + (bottom - top) * ratio),
  }
}

// ----- the settings dialog's level tables ----------------------------------------------

/** The usual seven price and seven time levels: the box's edges and the default's divisions. */
export const GANN_BOX_LEVEL_VALUES: readonly number[] = [0, ...GANN_BOX_RATIOS, 1]
/** The bands' transparency (a 5% fill). */
export const GANN_BOX_TRANSPARENCY = 95

/** A table an untouched box reads as: every level on, in the drawing's line. */
export function defaultGannBoxLevels(drawing: GannBoxDrawing): DrawingLevel[] {
  return GANN_BOX_LEVEL_VALUES.map((value) => ({
    on: true,
    value,
    color: drawing.lineColor,
    width: value === 0 || value === 1 ? drawing.lineWidth : 1,
    style: drawing.lineStyle,
  }))
}

interface BoxLevel {
  level: DrawingLevel
  /** Its x (time levels) or y (price levels) on screen. */
  at: number
  color: string
}

/**
 * The on levels of one table, placed between the box's edges: a level's
 * value is its fraction of the way from a (b when reversed), so 0 is a's
 * edge. Sorted along the axis.
 */
export function gannBoxLevelPositions(
  drawing: GannBoxDrawing,
  levels: readonly DrawingLevel[],
  from: number,
  to: number,
): BoxLevel[] {
  const [start, end] = drawing.reverse === true ? [to, from] : [from, to]
  const oneColor = drawing.oneColor === true ? drawing.oneColorValue ?? drawing.lineColor : null
  return levels
    .filter((level) => level.on && Number.isFinite(level.value))
    .map((level) => ({ level, at: start + (end - start) * level.value, color: oneColor ?? level.color }))
    .sort((p, q) => p.at - q.at)
}

function drawLevelLabel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, align: CanvasTextAlign, baseline: CanvasTextBaseline, color: string): void {
  ctx.save()
  ctx.globalAlpha = 1
  ctx.font = LABEL_FONT
  ctx.fillStyle = color
  ctx.textAlign = align
  ctx.textBaseline = baseline
  ctx.fillText(text, x, y)
  ctx.restore()
}

/** The box as its settings have it: bands, level lines, labels and angles. */
function drawLeveledBox(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, drawing: GannBoxDrawing): void {
  const a = toScreen(frame, drawing.a)
  const b = toScreen(frame, drawing.b)
  const left = Math.min(a.x, b.x)
  const right = Math.max(a.x, b.x)
  const top = Math.min(a.y, b.y)
  const bottom = Math.max(a.y, b.y)
  const priceLevels = gannBoxLevelPositions(drawing, Array.isArray(drawing.priceLevels) ? drawing.priceLevels : defaultGannBoxLevels(drawing), a.y, b.y)
  const timeLevels = gannBoxLevelPositions(drawing, Array.isArray(drawing.timeLevels) ? drawing.timeLevels : defaultGannBoxLevels(drawing), a.x, b.x)

  // Bands between neighbouring levels, in the further level's colour.
  if (drawing.priceBackground !== false) {
    const alpha = drawing.lineOpacity * (1 - (drawing.priceTransparency ?? GANN_BOX_TRANSPARENCY) / 100)
    for (let index = 1; index < priceLevels.length; index += 1) {
      const [p, q] = [priceLevels[index - 1], priceLevels[index]]
      fillPolygon(ctx, [{ x: left, y: p.at }, { x: right, y: p.at }, { x: right, y: q.at }, { x: left, y: q.at }], q.color, alpha)
    }
  }
  if (drawing.timeBackground === true) {
    const alpha = drawing.lineOpacity * (1 - (drawing.timeTransparency ?? GANN_BOX_TRANSPARENCY) / 100)
    for (let index = 1; index < timeLevels.length; index += 1) {
      const [p, q] = [timeLevels[index - 1], timeLevels[index]]
      fillPolygon(ctx, [{ x: p.at, y: top }, { x: q.at, y: top }, { x: q.at, y: bottom }, { x: p.at, y: bottom }], q.color, alpha)
    }
  }
  for (const { level, at, color } of priceLevels) {
    strokeStyled(ctx, { x: left, y: at }, { x: right, y: at }, color, level.width ?? drawing.lineWidth, level.style ?? drawing.lineStyle)
  }
  for (const { level, at, color } of timeLevels) {
    strokeStyled(ctx, { x: at, y: top }, { x: at, y: bottom }, color, level.width ?? drawing.lineWidth, level.style ?? drawing.lineStyle)
  }
  if (drawing.angles !== false) {
    ctx.save()
    ctx.globalAlpha = drawing.lineOpacity * 0.55
    ctx.lineWidth = 1
    drawSegment(ctx, left, top, right, bottom)
    drawSegment(ctx, left, bottom, right, top)
    ctx.restore()
  }
  for (const { level, at, color } of priceLevels) {
    const text = formatLevel(level.value)
    if (drawing.leftLabels === true) drawLevelLabel(ctx, text, left - 4, at, 'right', 'middle', color)
    if (drawing.rightLabels === true) drawLevelLabel(ctx, text, right + 4, at, 'left', 'middle', color)
  }
  for (const { level, at, color } of timeLevels) {
    const text = formatLevel(level.value)
    if (drawing.topLabels === true) drawLevelLabel(ctx, text, at, top - 4, 'center', 'bottom', color)
    if (drawing.bottomLabels === true) drawLevelLabel(ctx, text, at, bottom + 4, 'center', 'top', color)
  }
}

type G = GannBoxDrawing

/** Writes `key` onto every stored level of both tables (the toolbar's colour,
 *  width and style apply to the whole box). */
function setOnLevels<K extends 'color' | 'width' | 'style'>(drawing: G, key: K, value: DrawingLevel[K]): void {
  for (const table of ['priceLevels', 'timeLevels'] as const) {
    const levels = drawing[table]
    if (Array.isArray(levels)) drawing[table] = levels.map((level) => ({ ...level, [key]: value }))
  }
}

export const gannBoxTool: DrawingToolModule<GannBoxDrawing> = {
  kind: 'gann-box',
  label: 'Gann Box',
  icon: '<g opacity="0.6"><path d="M10.5 6.5V18.5M14.5 6.5V18.5M6.5 10.5H18.5M6.5 14.5H18.5"/></g><path d="M6.5 6.5H16.5M18.5 8.5V18.5M18.5 18.5H8.5M6.5 16.5V6.5M7.91 17.09L17.09 7.91"/><circle cx="6.5" cy="18.5" r="2"/><circle cx="18.5" cy="6.5" r="2"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'gann-box', a: point, b: { ...point } }
  },

  updateDraft(drawing, point) {
    drawing.b = point
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  // Unset, the box is its tables' defaults, as the dialog shows them: a first edit changes only itself.
  render(ctx, frame, drawing) {
    drawLeveledBox(ctx, frame, drawing)
  },

  handles: twoPointHandles,

  dragHandle(drawing, _original, role, point) {
    dragTwoPoint(drawing, role, point)
  },

  move: moveTwoPoint,

  // Anywhere in the box (or just off its outline).
  hitTest(drawing, frame, x, y) {
    const { left, right, top, bottom } = gannBoxGeometry(drawing, frame)
    return x >= left - LINE_HIT_RADIUS && x <= right + LINE_HIT_RADIUS
      && y >= top - LINE_HIT_RADIUS && y <= bottom + LINE_HIT_RADIUS
  },

  isPersisted: isTwoPointPersisted,

  normalize(drawing) {
    return dropInvalid(drawing, {
      priceLevels: isLevelList,
      timeLevels: isLevelList,
      leftLabels: isBoolean,
      rightLabels: isBoolean,
      topLabels: isBoolean,
      bottomLabels: isBoolean,
      priceBackground: isBoolean,
      timeBackground: isBoolean,
      priceTransparency: inRange(0, 100),
      timeTransparency: inRange(0, 100),
      oneColor: isBoolean,
      oneColorValue: isColorString,
      angles: isBoolean,
      reverse: isBoolean,
    })
  },

  // The usual Gann box. Angles are the box's two diagonals (the default's), not
  // the usual fan of angles; the toolbar's colour, width and style are
  // the Line row's and apply to every level.
  settings: {
    style: [
      {
        type: 'line', id: 'line', label: 'Line', toolbar: ['color', 'width', 'style'],
        fields: {
          color: { get: (drawing) => drawing.lineColor, set: (drawing, value) => { drawing.lineColor = value; setOnLevels(drawing, 'color', value) } },
          width: { get: (drawing) => drawing.lineWidth, set: (drawing, value) => { drawing.lineWidth = value; setOnLevels(drawing, 'width', value) } },
          style: { get: (drawing) => drawing.lineStyle, set: (drawing, value: DrawingLineStyle) => { drawing.lineStyle = value; setOnLevels(drawing, 'style', value) } },
          opacity: { get: (drawing) => drawing.lineOpacity, set: (drawing, value) => { drawing.lineOpacity = value } },
        },
      },
      { type: 'levels', id: 'price-levels', label: 'Price levels', value: levelsField<G>('priceLevels', defaultGannBoxLevels), width: true, style: true },
      { type: 'checkbox', id: 'left-labels', label: 'Left labels', value: 'leftLabels' },
      { type: 'checkbox', id: 'right-labels', label: 'Right labels', value: 'rightLabels' },
      { type: 'checkbox', id: 'price-background', label: 'Price background', value: onUnlessOff<G>('priceBackground') },
      transparencyRow<G>('price-transparency', 'Price background transparency', 'priceTransparency', GANN_BOX_TRANSPARENCY),
      { type: 'levels', id: 'time-levels', label: 'Time levels', value: levelsField<G>('timeLevels', defaultGannBoxLevels), width: true, style: true },
      { type: 'checkbox', id: 'top-labels', label: 'Top labels', value: 'topLabels' },
      { type: 'checkbox', id: 'bottom-labels', label: 'Bottom labels', value: 'bottomLabels' },
      { type: 'checkbox', id: 'time-background', label: 'Time background', value: 'timeBackground' },
      transparencyRow<G>('time-transparency', 'Time background transparency', 'timeTransparency', GANN_BOX_TRANSPARENCY),
      { type: 'group', label: 'Options' },
      { type: 'color', id: 'one-color', label: 'Use one colour', toggle: 'oneColor', color: withDefault<G, string>('oneColorValue', (drawing) => drawing.lineColor) },
      { type: 'checkbox', id: 'angles', label: 'Angles', value: onUnlessOff<G>('angles') },
      { type: 'checkbox', id: 'reverse', label: 'Reverse', value: 'reverse' },
    ],
  },

  // Reverse in the right-click menu too, ticked while on.
  menuEntries(drawing, context) {
    return [{
      label: 'Reverse',
      checked: drawing.reverse === true,
      run: () => context.edit((target) => { target.reverse = target.reverse !== true }),
    }]
  },
}
