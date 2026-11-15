import type { InfoLineDrawing, LineStat } from '../types'
import { drawLineText } from './drawing-text'
import { dropInvalid, drawLineExtras, LINE_EXTRA_CHECKS, lineStyleRows, onUnlessOff, TEXT_CHECKS, withDefault } from './line-settings'
import {
  dragTwoPoint,
  hitsLine,
  isTwoPointPersisted,
  lineSegment,
  moveTwoPoint,
  toScreen,
  twoPointHandles,
} from './line-shared'
import { drawLineStats } from './line-stats'
import { textTabRows } from './settings-kit'
import { drawSegment, pointsDistance } from './shared'
import type { DrawingToolModule } from './types'

/** What an info line's Stats default to: what the chip always showed. */
export const INFO_LINE_DEFAULT_STATS: readonly LineStat[] = ['price-range', 'percent-change', 'bars', 'angle']

export const infoLineTool: DrawingToolModule<InfoLineDrawing> = {
  kind: 'info-line',
  label: 'Info Line',
  icon: '<g opacity="0.6"><path d="M14.5 16.5H18.5"/></g><path d="M6.91 17.09L17.09 6.91"/><rect x="12.5" y="13.5" width="8" height="6" rx="1"/><circle cx="5.5" cy="18.5" r="2"/><circle cx="18.5" cy="5.5" r="2"/>',
  placement: 'draft',

  create(base, point) {
    return { ...base, kind: 'info-line', a: point, b: { ...point } }
  },

  updateDraft(drawing, point) {
    drawing.b = point
  },

  hasSize(drawing, frame) {
    return pointsDistance(frame, drawing.a, drawing.b) >= 4
  },

  render(ctx, frame, drawing, context) {
    const a = toScreen(frame, drawing.a)
    const b = toScreen(frame, drawing.b)
    const seg = lineSegment(drawing, frame)
    drawSegment(ctx, seg.x1, seg.y1, seg.x2, seg.y2)
    drawLineExtras(ctx, frame, drawing, context, [])
    // Green rising and red falling. Unset, the stats are as the dialog shows
    // them (the defaults, centred, always shown), so a first edit changes only itself.
    const color = drawing.b.price >= drawing.a.price ? frame.colors.up : frame.colors.down
    const stats = Array.isArray(drawing.stats) ? drawing.stats : INFO_LINE_DEFAULT_STATS
    if (stats.length > 0 && (drawing.alwaysShowStats !== false || context.isSelected() || context.isHovered())) {
      drawLineStats(ctx, frame, drawing.a, drawing.b, context.precision, stats, drawing.statsPosition ?? 'center', color)
    }
    drawLineText(ctx, a.x, a.y, b.x, b.y, drawing)
  },

  handles: twoPointHandles,

  dragHandle(drawing, _original, role, point) {
    dragTwoPoint(drawing, role, point)
  },

  move: moveTwoPoint,

  hitTest: hitsLine,

  isPersisted: isTwoPointPersisted,

  normalize(drawing) {
    return dropInvalid(drawing, LINE_EXTRA_CHECKS, TEXT_CHECKS)
  },

  // The usual trend-line dialog, Stats on and centred, always shown.
  settings: {
    style: lineStyleRows<InfoLineDrawing>({
      stats: withDefault<InfoLineDrawing, string[]>('stats', () => [...INFO_LINE_DEFAULT_STATS]),
      statsPosition: 'center',
      alwaysShowStats: onUnlessOff<InfoLineDrawing>('alwaysShowStats'),
    }),
    text: textTabRows(),
  },
}
