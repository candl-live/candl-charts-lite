import type { SurfaceFrame } from '../../surface/types'
import { isFibonacciLevel, normalizeFibonacciLevels } from '../fibonacci'
import type { FibonacciLevel, FibonacciSpeedFanDrawing } from '../types'
import {
  applyFibonacciPatch,
  backgroundRows,
  beginLabels,
  drawConstruction,
  drawLevelLabel,
  FIB_GUIDE_COLOR,
  isPersistedFibonacci,
  levelColor,
  levelsField,
  levelsLineRow,
  levelTable,
  movePoints,
  newFibonacciFields,
  oneColorRow,
  pointHandles,
  REFERENCE_LEVELS,
  visibleLevels,
} from './fibonacci-family'
import { defaultLevelsFor, formatFibRatio } from './fibonacci-shared'
import { dropInvalidFields, type FieldCheck, isBoolean, isColorString, isLevelTable, isLineStyleValue, isLineWidth } from './optional-fields'
import { drawSegment, extendedSegment, LINE_HIT_RADIUS, pointsDistance, pointSegmentDistance, setLineStyle } from './shared'
import type { DrawingToolModule, SettingsField } from './types'

interface Pt {
  x: number
  y: number
}

/**
 * The fan on screen: its origin (a; reversed, a's time at b's price), and the
 * points its price levels (on b's vertical) and time levels (on the
 * horizontal through b; reversed, through a) are measured along. Reversed,
 * price levels run from b's price toward a's: the fan turned upside down
 * inside the same a–b box.
 */
export function fanGeometry(drawing: FibonacciSpeedFanDrawing, frame: SurfaceFrame) {
  const ax = frame.timeToX(drawing.a.time)
  const ay = frame.priceToY(drawing.a.price)
  const bx = frame.timeToX(drawing.b.time)
  const by = frame.priceToY(drawing.b.price)
  const reverse = drawing.reverse === true
  return {
    ax, ay, bx, by,
    origin: { x: ax, y: reverse ? by : ay },
    priceAt: (ratio: number): Pt => ({ x: bx, y: reverse ? by + (ay - by) * ratio : ay + (by - ay) * ratio }),
    timeAt: (ratio: number): Pt => ({ x: ax + (bx - ax) * ratio, y: reverse ? ay : by }),
  }
}

/** Where the ray from `origin` through `target` leaves the plot (never short of the target). */
export function rayEnd(origin: Pt, target: Pt, frame: SurfaceFrame): Pt {
  const dx = target.x - origin.x
  const dy = target.y - origin.y
  const reach = (from: number, delta: number, size: number): number => (
    delta > 1e-9 ? (size - from) / delta : delta < -1e-9 ? -from / delta : Infinity
  )
  const scale = Math.min(reach(origin.x, dx, frame.plotWidth), reach(origin.y, dy, frame.plotHeight))
  const s = Number.isFinite(scale) ? Math.max(1, scale) : 1
  return { x: origin.x + dx * s, y: origin.y + dy * s }
}

/**
 * One ray per price level, from a through the level's point on the vertical
 * at b (0% at a's price, 100% through b), carried on to the plot's edge on
 * b's side.
 */
export function speedFanRays(drawing: FibonacciSpeedFanDrawing, frame: SurfaceFrame) {
  const geometry = fanGeometry(drawing, frame)
  const { origin } = geometry
  const rightward = geometry.bx >= geometry.ax
  return visibleLevels(drawing).map((level) => {
    const ratio = level.value / 100
    const target = geometry.priceAt(ratio)
    const ray = extendedSegment(origin.x, origin.y, target.x, target.y, !rightward, rightward, frame.plotWidth)
    // extendedSegment orders its ends left to right; the far end is b's side.
    const end = rightward ? { x: ray.x2, y: ray.y2 } : { x: ray.x1, y: ray.y1 }
    return { level, ratio, target, end }
  })
}

/** The time levels' table (absent: the usual values, all off). */
export function speedFanTimeLevels(drawing: FibonacciSpeedFanDrawing): FibonacciLevel[] {
  return Array.isArray(drawing.timeLevels)
    ? drawing.timeLevels.filter(isFibonacciLevel)
    : levelTable({ ...drawing, levels: [] }, 'levels', () => [], REFERENCE_LEVELS.speedFan)
}

/** One ray per visible time level: from the origin through the level's point on the horizontal at b, to the plot's edge. */
export function speedFanTimeRays(drawing: FibonacciSpeedFanDrawing, frame: SurfaceFrame) {
  const geometry = fanGeometry(drawing, frame)
  return normalizeFibonacciLevels(speedFanTimeLevels(drawing), () => [])
    .filter((level) => level.visible)
    .map((level) => {
      const ratio = level.value / 100
      const target = geometry.timeAt(ratio)
      return { level, ratio, target, end: rayEnd(geometry.origin, target, frame) }
    })
}

/** Which label runs show. Price labels absent: on b's side only (as the fan always had them). */
export function speedFanLabelSides(drawing: FibonacciSpeedFanDrawing) {
  const rightward = drawing.b.time >= drawing.a.time
  return {
    left: drawing.showLeftLabels ?? !rightward,
    right: drawing.showRightLabels ?? rightward,
    top: drawing.showTopLabels !== false,
    bottom: drawing.showBottomLabels !== false,
  }
}

type Ray = ReturnType<typeof speedFanRays>[number]

function fillBands(ctx: CanvasRenderingContext2D, drawing: FibonacciSpeedFanDrawing, origin: Pt, rays: readonly Ray[]): void {
  for (let index = 0; index < rays.length - 1; index += 1) {
    const current = rays[index]
    if (current.level.fillOpacity <= 0) continue
    const next = rays[index + 1]
    ctx.globalAlpha = current.level.fillOpacity
    ctx.fillStyle = levelColor(drawing, current.level)
    ctx.beginPath()
    ctx.moveTo(origin.x, origin.y)
    ctx.lineTo(current.end.x, current.end.y)
    ctx.lineTo(next.end.x, next.end.y)
    ctx.closePath()
    ctx.fill()
  }
}

/** The grid: a horizontal across the a–b box at each price level, a vertical at each time level. */
function drawGrid(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, drawing: FibonacciSpeedFanDrawing, rays: readonly Ray[], timeRays: readonly Ray[]): void {
  const geometry = fanGeometry(drawing, frame)
  const left = Math.min(geometry.ax, geometry.bx)
  const right = Math.max(geometry.ax, geometry.bx)
  const top = Math.min(geometry.ay, geometry.by)
  const bottom = Math.max(geometry.ay, geometry.by)
  ctx.save()
  ctx.globalAlpha = drawing.lineOpacity
  ctx.strokeStyle = drawing.gridColor ?? FIB_GUIDE_COLOR
  ctx.lineWidth = drawing.gridWidth ?? 1
  setLineStyle(ctx, drawing.gridStyle ?? 'dashed')
  for (const ray of rays) drawSegment(ctx, left, ray.target.y, right, ray.target.y)
  for (const ray of timeRays) drawSegment(ctx, ray.target.x, top, ray.target.x, bottom)
  ctx.restore()
}

const SPEED_FAN_CHECKS: Record<string, FieldCheck> = {
  timeLevels: isLevelTable,
  showLeftLabels: isBoolean,
  showRightLabels: isBoolean,
  showTopLabels: isBoolean,
  showBottomLabels: isBoolean,
  grid: isBoolean,
  gridColor: isColorString,
  gridWidth: isLineWidth,
  gridStyle: isLineStyleValue,
  reverse: isBoolean,
}

/** A label-run checkbox, read with its default. */
function sideField(
  key: 'showLeftLabels' | 'showRightLabels' | 'showTopLabels' | 'showBottomLabels',
  side: 'left' | 'right' | 'top' | 'bottom',
): SettingsField<FibonacciSpeedFanDrawing, boolean> {
  return {
    get: (drawing) => speedFanLabelSides(drawing)[side],
    set: (drawing, on) => { drawing[key] = on },
  }
}

export const fibonacciSpeedFanTool: DrawingToolModule<FibonacciSpeedFanDrawing> = {
  kind: 'fibonacci-speed-fan',
  label: 'Fibonacci Speed Fan',
  icon: '<g opacity="0.6"><path d="M5.5 5.5H16.5M18.5 7.5V18.5M5.5 16.5V5.5M7.5 18.5H18.5"/></g><path d="M6.91 17.09L17.09 6.91M7.29 17.61L18.5 12M6.39 16.71L12 5.5"/><circle cx="5.5" cy="18.5" r="2"/><circle cx="18.5" cy="5.5" r="2"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'fibonacci-speed-fan', a: point, b: { ...point }, ...newFibonacciFields('fibonacci-speed-fan') }
  },

  updateDraft(drawing, point) {
    drawing.b = point
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing) {
    const geometry = fanGeometry(drawing, frame)
    const { origin } = geometry
    const rays = speedFanRays(drawing, frame)
    const timeRays = speedFanTimeRays(drawing, frame)
    // Bands between neighbouring rays, each in the lower level's colour.
    if (drawing.fillsHidden !== true) {
      fillBands(ctx, drawing, origin, rays)
      fillBands(ctx, drawing, origin, timeRays)
    }
    drawConstruction(ctx, frame, drawing, [drawing.a, drawing.b])
    if (drawing.grid === true) drawGrid(ctx, frame, drawing, rays, timeRays)
    if (drawing.linesHidden === true) return
    ctx.globalAlpha = drawing.lineOpacity
    for (const ray of [...rays, ...timeRays]) {
      ctx.strokeStyle = levelColor(drawing, ray.level)
      drawSegment(ctx, origin.x, origin.y, ray.end.x, ray.end.y)
    }
    const sides = speedFanLabelSides(drawing)
    const label = (ray: Ray, x: number, y: number): void => {
      drawLevelLabel(ctx, frame, formatFibRatio(ray.level.value), x, y, levelColor(drawing, ray.level))
    }
    const runs = [
      { on: sides.right, rays, align: 'left', baseline: 'middle', at: (ray: Ray) => [Math.max(geometry.ax, geometry.bx) + 4, ray.target.y] },
      { on: sides.left, rays, align: 'right', baseline: 'middle', at: (ray: Ray) => [Math.min(geometry.ax, geometry.bx) - 4, ray.target.y] },
      { on: sides.top, rays: timeRays, align: 'center', baseline: 'bottom', at: (ray: Ray) => [ray.target.x, Math.min(geometry.ay, geometry.by) - 4] },
      { on: sides.bottom, rays: timeRays, align: 'center', baseline: 'top', at: (ray: Ray) => [ray.target.x, Math.max(geometry.ay, geometry.by) + 4] },
    ] as const
    for (const run of runs) {
      if (!run.on || run.rays.length === 0) continue
      ctx.save()
      beginLabels(ctx, drawing, run.align, run.baseline)
      for (const ray of run.rays) {
        const [x, y] = run.at(ray)
        label(ray, x, y)
      }
      ctx.restore()
    }
  },

  handles(drawing, frame) {
    return pointHandles(frame, drawing)
  },

  dragHandle(drawing, _original, role, point) {
    if (role === 'a') drawing.a = point
    else if (role === 'b') drawing.b = point
  },

  move: movePoints,

  hitTest(drawing, frame, x, y) {
    const { origin } = fanGeometry(drawing, frame)
    const rayHit = drawing.linesHidden !== true && [...speedFanRays(drawing, frame), ...speedFanTimeRays(drawing, frame)].some((ray) => (
      pointSegmentDistance(x, y, origin.x, origin.y, ray.end.x, ray.end.y) <= LINE_HIT_RADIUS
    ))
    const ax = frame.timeToX(drawing.a.time)
    const ay = frame.priceToY(drawing.a.price)
    return rayHit || pointSegmentDistance(x, y, ax, ay, frame.timeToX(drawing.b.time), frame.priceToY(drawing.b.price)) <= LINE_HIT_RADIUS
  },

  applyStylePatch: applyFibonacciPatch,

  isPersisted: isPersistedFibonacci,

  normalize(drawing) {
    return dropInvalidFields(drawing, SPEED_FAN_CHECKS)
  },

  // The usual Fib speed resistance fan.
  settings: {
    style: [
      levelsLineRow(['color', 'width', 'style']),
      { type: 'levels', id: 'levels', label: 'Price levels', value: levelsField('levels', defaultLevelsFor('fibonacci-speed-fan'), REFERENCE_LEVELS.speedFan) },
      { type: 'checkbox', id: 'left-labels', label: 'Left labels', value: sideField('showLeftLabels', 'left') },
      { type: 'checkbox', id: 'right-labels', label: 'Right labels', value: sideField('showRightLabels', 'right') },
      { type: 'levels', id: 'time-levels', label: 'Time levels', value: levelsField('timeLevels', () => [], REFERENCE_LEVELS.speedFan) },
      { type: 'checkbox', id: 'top-labels', label: 'Top labels', value: sideField('showTopLabels', 'top') },
      { type: 'checkbox', id: 'bottom-labels', label: 'Bottom labels', value: sideField('showBottomLabels', 'bottom') },
      oneColorRow(),
      ...backgroundRows<FibonacciSpeedFanDrawing>(),
      {
        type: 'line',
        id: 'grid',
        label: 'Grid',
        toggle: 'grid',
        fields: {
          color: { get: (drawing) => drawing.gridColor ?? FIB_GUIDE_COLOR, set: (drawing, value) => { drawing.gridColor = value } },
          width: { get: (drawing) => drawing.gridWidth ?? 1, set: (drawing, value) => { drawing.gridWidth = value } },
          style: { get: (drawing) => drawing.gridStyle ?? 'dashed', set: (drawing, value) => { drawing.gridStyle = value } },
        },
        toolbar: false,
      },
      { type: 'checkbox', id: 'reverse', label: 'Reverse', value: 'reverse' },
    ],
  },

  menuEntries(_drawing, context) {
    return [{ label: 'Reverse', run: () => context.edit((drawing) => { drawing.reverse = drawing.reverse !== true }) }]
  },
}
