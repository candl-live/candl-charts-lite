import type { SurfaceFrame } from '../../surface/types'
import type { DrawingLevel, PitchforkDrawing } from '../types'
import { fillBand, lerpPoint, rayDistance, rayEnd, toScreen, type ScreenPoint } from './line-shared'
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
import { drawSegment, isPoint, LINE_HIT_RADIUS, pointsDistance, pointSegmentDistance, shiftPoint } from './shared'
import type { DrawingToolModule, SettingsOption, ToolSettings } from './types'

const FILL_ALPHA = 0.06

export type PitchforkKind = PitchforkDrawing['kind']

/** A fork on screen: the median runs from `origin` through `target`; the
 *  tines run parallel to it from `upper` and `lower`. */
export interface Fork {
  origin: ScreenPoint
  target: ScreenPoint
  upper: ScreenPoint
  lower: ScreenPoint
}

/**
 * Where each variant puts its median and tines, from the handle a and the
 * tine anchors b and c (screen points, so the median is straight on screen):
 * - pitchfork (Andrews): from a to the middle of b–c, tines through b and c;
 * - Schiff: the median starts halfway along a–b;
 * - modified Schiff: it starts halfway from a to the middle of b–c;
 * - inside: from a, tines a quarter and three quarters along b–c.
 */
export function forkFor(kind: PitchforkKind, a: ScreenPoint, b: ScreenPoint, c: ScreenPoint): Fork {
  const target = lerpPoint(b, c, 0.5)
  if (kind === 'schiff-pitchfork') return { origin: lerpPoint(a, b, 0.5), target, upper: b, lower: c }
  if (kind === 'modified-schiff-pitchfork') return { origin: lerpPoint(a, target, 0.5), target, upper: b, lower: c }
  if (kind === 'inside-pitchfork') return { origin: a, target, upper: lerpPoint(b, c, 0.25), lower: lerpPoint(b, c, 0.75) }
  return { origin: a, target, upper: b, lower: c }
}

// ----- levels (the settings dialog's table) --------------------------------------

/** The usual pitchfork levels: coefficients of the tines' distance from the median. */
export const PITCHFORK_LEVEL_VALUES: readonly number[] = [0.25, 0.382, 0.5, 0.618, 0.75, 1, 1.5, 1.75, 2]
const LEVEL_COLORS = ['#ffb74d', '#81c784', '#089981', '#00897b', '#64b5f6', null, '#9c27b0', '#e91e63', '#f23645']
/** The fill's transparency on an untouched fork (the legacy 6% fill). */
export const PITCHFORK_TRANSPARENCY = 94

/**
 * The table an untouched fork reads as: the usual nine coefficients with
 * only 1 (the tines, in the drawing's own line) on, since that's all ever drawn by default
 * drew. The usual layout also turns 0.5 on by default.
 */
export function defaultPitchforkLevels(drawing: PitchforkDrawing): DrawingLevel[] {
  return PITCHFORK_LEVEL_VALUES.map((value, index) => ({
    on: value === 1,
    value,
    color: LEVEL_COLORS[index] ?? drawing.lineColor,
    width: drawing.lineWidth,
    style: drawing.lineStyle,
  }))
}

/** Whether the dialog set anything (else the fork is drawn as always drawn it). */
function hasForkSettings(drawing: PitchforkDrawing): boolean {
  return drawing.pitchforkLevels !== undefined || drawing.background !== undefined
    || drawing.transparency !== undefined || drawing.extendLines !== undefined
}

/** The level lines on screen: each on level's upper and lower line, from its
 *  start on the base line (or, Extend lines, the plot's edge behind it) to the
 *  plot's edge ahead. Sorted nearest the median first. */
export function pitchforkLevelLines(
  frame: SurfaceFrame,
  fork: Fork,
  levels: readonly DrawingLevel[],
  extendLines: boolean,
): Array<{ level: DrawingLevel; upper: [ScreenPoint, ScreenPoint]; lower: [ScreenPoint, ScreenPoint] }> {
  const dx = fork.target.x - fork.origin.x
  const dy = fork.target.y - fork.origin.y
  const line = (start: ScreenPoint): [ScreenPoint, ScreenPoint] => [
    extendLines ? rayEnd(frame, start, -dx, -dy) : start,
    rayEnd(frame, start, dx, dy),
  ]
  return levels
    .filter((level) => level.on && Number.isFinite(level.value) && level.value > 0)
    .sort((p, q) => p.value - q.value)
    .map((level) => ({
      level,
      upper: line(lerpPoint(fork.target, fork.upper, level.value)),
      lower: line(lerpPoint(fork.target, fork.lower, level.value)),
    }))
}

function forkGeometry(drawing: PitchforkDrawing, frame: SurfaceFrame) {
  const a = toScreen(frame, drawing.a)
  const b = toScreen(frame, drawing.b)
  const c = toScreen(frame, drawing.c)
  const fork = forkFor(drawing.kind, a, b, c)
  return { a, b, c, fork, dx: fork.target.x - fork.origin.x, dy: fork.target.y - fork.origin.y }
}

function drawFork(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, drawing: PitchforkDrawing): void {
  const { a, b, c, fork, dx, dy } = forkGeometry(drawing, frame)
  // The base b–c, dashed, under everything; a Schiff fork's median starts off
  // a, so a dashed line ties a to it too (else a's handle floats on nothing).
  ctx.save()
  ctx.globalAlpha = drawing.lineOpacity * 0.5
  ctx.lineWidth = 1
  ctx.setLineDash([4, 4])
  drawSegment(ctx, b.x, b.y, c.x, c.y)
  if (Math.hypot(fork.origin.x - a.x, fork.origin.y - a.y) >= 1) drawSegment(ctx, a.x, a.y, fork.origin.x, fork.origin.y)
  ctx.restore()
  if (Math.hypot(dx, dy) < 1e-6) return
  if (hasForkSettings(drawing)) {
    drawLeveledFork(ctx, frame, drawing, fork)
    return
  }
  const upperEnd = rayEnd(frame, fork.upper, dx, dy)
  const lowerEnd = rayEnd(frame, fork.lower, dx, dy)
  const medianEnd = rayEnd(frame, fork.origin, dx, dy)
  fillBand(ctx, [fork.upper, upperEnd, lowerEnd, fork.lower], drawing.lineColor, drawing.lineOpacity, FILL_ALPHA)
  drawSegment(ctx, fork.upper.x, fork.upper.y, upperEnd.x, upperEnd.y)
  drawSegment(ctx, fork.lower.x, fork.lower.y, lowerEnd.x, lowerEnd.y)
  drawSegment(ctx, fork.origin.x, fork.origin.y, medianEnd.x, medianEnd.y)
}

/** The fork as its settings have it: the bands between levels, each level's
 *  lines in its own style, then the median in the drawing's line. */
function drawLeveledFork(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, drawing: PitchforkDrawing, fork: Fork): void {
  const levels = Array.isArray(drawing.pitchforkLevels) ? drawing.pitchforkLevels : defaultPitchforkLevels(drawing)
  const lines = pitchforkLevelLines(frame, fork, levels, drawing.extendLines === true)
  if (drawing.background !== false && lines.length > 0) {
    const alpha = drawing.lineOpacity * (1 - (drawing.transparency ?? PITCHFORK_TRANSPARENCY) / 100)
    // Across the median between the innermost level's lines, then outwards
    // band by band on each side, in the outer level's colour.
    const [inner] = lines
    fillPolygon(ctx, [inner.upper[0], inner.upper[1], inner.lower[1], inner.lower[0]], inner.level.color, alpha)
    for (let index = 1; index < lines.length; index += 1) {
      const near = lines[index - 1]
      const far = lines[index]
      fillPolygon(ctx, [near.upper[0], near.upper[1], far.upper[1], far.upper[0]], far.level.color, alpha)
      fillPolygon(ctx, [near.lower[0], near.lower[1], far.lower[1], far.lower[0]], far.level.color, alpha)
    }
  }
  for (const { level, upper, lower } of lines) {
    const width = level.width ?? drawing.lineWidth
    const style = level.style ?? drawing.lineStyle
    strokeStyled(ctx, upper[0], upper[1], level.color, width, style)
    strokeStyled(ctx, lower[0], lower[1], level.color, width, style)
  }
  const medianEnd = rayEnd(frame, fork.origin, fork.target.x - fork.origin.x, fork.target.y - fork.origin.y)
  drawSegment(ctx, fork.origin.x, fork.origin.y, medianEnd.x, medianEnd.y)
}

/** The usual Style select: switching it turns the fork into that variant. */
export const PITCHFORK_VARIANT_OPTIONS: readonly SettingsOption<PitchforkKind>[] = [
  { value: 'pitchfork', label: 'Original' },
  { value: 'schiff-pitchfork', label: 'Schiff' },
  { value: 'modified-schiff-pitchfork', label: 'Modified Schiff' },
  { value: 'inside-pitchfork', label: 'Inside' },
]

/**
 * One dialog for all four variants (the usual): Median line, the levels
 * table, Background and its transparency, Style (the variant) and Extend
 * lines. Shared by every variant's module, so the dialog keeps working when
 * Style changes the drawing's kind.
 */
export const PITCHFORK_SETTINGS: ToolSettings<PitchforkDrawing> = {
  style: [
    { type: 'line', id: 'line', label: 'Median line', toolbar: ['color', 'width'] },
    { type: 'levels', id: 'levels', label: 'Levels', value: levelsField<PitchforkDrawing>('pitchforkLevels', defaultPitchforkLevels), width: true, style: true },
    { type: 'checkbox', id: 'background', label: 'Background', value: onUnlessOff<PitchforkDrawing>('background') },
    transparencyRow<PitchforkDrawing>('transparency', 'Background transparency', 'transparency', PITCHFORK_TRANSPARENCY),
    {
      type: 'select', id: 'variant', label: 'Style', options: PITCHFORK_VARIANT_OPTIONS,
      value: {
        get: (drawing) => drawing.kind,
        set: (drawing, value) => {
          const variant = PITCHFORK_VARIANT_OPTIONS.find((option) => option.value === value)
          if (!variant) return
          // A drawing named by its tool ("Pitchfork 1") is named by the new one ("Schiff Pitchfork 1").
          const number = drawing.name?.match(new RegExp(`^${FORK_LABELS.get(drawing.kind)} ([1-9]\\d*)$`))?.[1]
          drawing.kind = variant.value
          if (number) drawing.name = `${FORK_LABELS.get(drawing.kind)} ${number}`
        },
      },
    },
    { type: 'checkbox', id: 'extend-lines', label: 'Extend lines', value: 'extendLines' },
  ],
}

const PITCHFORK_CHECKS = {
  pitchforkLevels: isLevelList,
  background: isBoolean,
  transparency: inRange(0, 100),
  extendLines: isBoolean,
}

/** One pitchfork variant's module: they differ only in `forkFor`. */
/** Each variant's tool name, as its tool gives it. */
const FORK_LABELS = new Map<PitchforkKind, string>()

export function pitchforkTool(kind: PitchforkKind, label: string, icon: string): DrawingToolModule<PitchforkDrawing> {
  FORK_LABELS.set(kind, label)
  return {
    kind,
    label,
    icon,
    placement: 'draft',

    create(base, point) {
      return { ...base, kind, a: point, b: { ...point }, c: { ...point } }
    },

    // The handle a→b first (a drag, or two presses), then a press for c.
    draft: {
      initialStage: 'handle',
      press(draft, stage, context) {
        if (stage === 'handle') return { stage: context.hasSize(draft) ? 'tines' : stage, commit: false }
        return { stage, commit: context.frame !== null && pointsDistance(context.frame, draft.b, draft.c) >= 4 }
      },
      release(draft, stage, moved, context) {
        if (stage === 'handle' && moved && context.hasSize(draft)) return 'tines'
        return stage
      },
    },

    updateDraft(drawing, point, stage) {
      if (stage === 'tines') drawing.c = point
      else {
        drawing.b = point
        drawing.c = { ...point }
      }
    },

    // Until c is placed there's no fork: just the handle.
    renderDraft(ctx, frame, drawing, stage) {
      if (stage !== 'handle') return false
      const a = toScreen(frame, drawing.a)
      const b = toScreen(frame, drawing.b)
      drawSegment(ctx, a.x, a.y, b.x, b.y)
      return true
    },

    hasSize(drawing, frame) {
      return pointsDistance(frame, drawing.a, drawing.b) >= 4
    },

    render(ctx, frame, drawing) {
      drawFork(ctx, frame, drawing)
    },

    handles(drawing, frame) {
      return [
        { ...toScreen(frame, drawing.a), role: 'a' },
        { ...toScreen(frame, drawing.b), role: 'b' },
        { ...toScreen(frame, drawing.c), role: 'c' },
      ]
    },

    dragHandle(drawing, _original, role, point) {
      if (role === 'a') drawing.a = point
      else if (role === 'b') drawing.b = point
      else if (role === 'c') drawing.c = point
    },

    move(drawing, original, deltaTime, deltaPrice) {
      drawing.a = shiftPoint(original.a, deltaTime, deltaPrice)
      drawing.b = shiftPoint(original.b, deltaTime, deltaPrice)
      drawing.c = shiftPoint(original.c, deltaTime, deltaPrice)
    },

    // The median, either tine, the base, or a Schiff fork's tie to a; with
    // settings, any level's lines.
    hitTest(drawing, frame, x, y) {
      const { a, b, c, fork, dx, dy } = forkGeometry(drawing, frame)
      if (pointSegmentDistance(x, y, b.x, b.y, c.x, c.y) <= LINE_HIT_RADIUS) return true
      if (pointSegmentDistance(x, y, a.x, a.y, fork.origin.x, fork.origin.y) <= LINE_HIT_RADIUS) return true
      if (Math.hypot(dx, dy) < 1e-6) return false
      if (rayDistance(x, y, fork.origin, dx, dy) <= LINE_HIT_RADIUS) return true
      if (!hasForkSettings(drawing)) return [fork.upper, fork.lower].some((start) => rayDistance(x, y, start, dx, dy) <= LINE_HIT_RADIUS)
      const levels = Array.isArray(drawing.pitchforkLevels) ? drawing.pitchforkLevels : defaultPitchforkLevels(drawing)
      return pitchforkLevelLines(frame, fork, levels, drawing.extendLines === true).some(({ upper, lower }) => (
        [upper, lower].some(([p, q]) => pointSegmentDistance(x, y, p.x, p.y, q.x, q.y) <= LINE_HIT_RADIUS)
      ))
    },

    isPersisted(value) {
      return isPoint(value.a) && isPoint(value.b) && isPoint(value.c)
    },

    normalize(drawing) {
      return dropInvalid(drawing, PITCHFORK_CHECKS)
    },

    settings: PITCHFORK_SETTINGS,
  }
}
