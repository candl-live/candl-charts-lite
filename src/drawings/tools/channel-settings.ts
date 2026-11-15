import type { SurfaceFrame } from '../../surface/types'
import type { ChannelExtras, DisjointChannelDrawing, Drawing, DrawingPoint } from '../types'
import { drawLineText } from './drawing-text'
import { fillBand, toScreen, type ScreenPoint } from './line-shared'
import {
  CHANNEL_STAT_OPTIONS,
  drawEndPrices,
  FILL_CHECKS,
  type FieldCheck,
  isBoolean,
  isLineEndValue,
  isStatList,
  onUnlessOff,
  withDefault,
} from './line-settings'
import { drawLineEnd, drawLineStats } from './line-stats'
import { EXTEND_OPTIONS, extendField } from './settings-kit'
import { drawSegment, extendedSegment } from './shared'
import type { RenderContext, SettingsRow } from './types'

// The disjoint and flat channels' settings (the usual dialog for both):
// Line (with ends), Background, Extend, Price labels and Stats, and a Text tab
// whose label runs along the first edge. Absent fields draw the channel as the default
// always did: the faint fill in the line colour, the two edges, nothing else.

/** A channel drawing's fields the shared rows and renderer use. */
type Channel = Drawing & ChannelExtras

export const CHANNEL_CHECKS: Record<string, FieldCheck> = {
  ...FILL_CHECKS,
  leftEnd: isLineEndValue,
  rightEnd: isLineEndValue,
  extendLeft: isBoolean,
  extendRight: isBoolean,
  priceLabels: isBoolean,
  stats: isStatList,
}

/** The Style rows; `legacyAlpha` is the fill's opacity on an untouched channel. */
export function channelStyleRows<D extends Channel>(legacyAlpha: number): SettingsRow<D>[] {
  // Built over the disjoint channel's type (both channels have these keys).
  type C = DisjointChannelDrawing
  const rows: SettingsRow<C>[] = [
    { type: 'line', id: 'line', label: 'Line', ends: { left: 'leftEnd', right: 'rightEnd' } },
    {
      type: 'fill', id: 'background', label: 'Background',
      toggle: onUnlessOff<C>('background'),
      fields: {
        color: withDefault<C, string>('fillColor', (drawing) => drawing.lineColor),
        opacity: withDefault<C, number>('fillOpacity', (drawing) => legacyAlpha * drawing.lineOpacity),
      },
    },
    { type: 'select', id: 'extend', label: 'Extend', value: extendField<C>(), options: EXTEND_OPTIONS },
    { type: 'checkbox', id: 'price-labels', label: 'Price labels', value: 'priceLabels' },
    { type: 'checklist', id: 'stats', label: 'Stats', value: 'stats', options: CHANNEL_STAT_OPTIONS },
  ]
  return rows as unknown as SettingsRow<D>[]
}

/** One edge: its two stored points (the first is where its line starts). */
export type ChannelEdge = [DrawingPoint, DrawingPoint]

/** An edge on screen, run on to the plot's edges as the channel's Extend asks. */
export function channelEdgeOnScreen(frame: SurfaceFrame, drawing: ChannelExtras, edge: ChannelEdge): [ScreenPoint, ScreenPoint] {
  const p = toScreen(frame, edge[0])
  const q = toScreen(frame, edge[1])
  const seg = extendedSegment(p.x, p.y, q.x, q.y, drawing.extendLeft === true, drawing.extendRight === true, frame.plotWidth)
  return [{ x: seg.x1, y: seg.y1 }, { x: seg.x2, y: seg.y2 }]
}

/**
 * Draws a channel: its fill (`band` makes the polygon from the edges as
 * drawn), both edges, then what the Style and Text tabs turn on.
 */
export function drawChannel(
  ctx: CanvasRenderingContext2D,
  frame: SurfaceFrame,
  drawing: Channel,
  context: RenderContext,
  edges: [ChannelEdge, ChannelEdge],
  band: (first: [ScreenPoint, ScreenPoint], second: [ScreenPoint, ScreenPoint]) => ScreenPoint[],
  legacyAlpha: number,
): void {
  const first = channelEdgeOnScreen(frame, drawing, edges[0])
  const second = channelEdgeOnScreen(frame, drawing, edges[1])
  if (drawing.background !== false) {
    if (drawing.fillColor === undefined && drawing.fillOpacity === undefined) {
      fillBand(ctx, band(first, second), drawing.lineColor, drawing.lineOpacity, legacyAlpha)
    } else {
      fillBand(ctx, band(first, second), drawing.fillColor ?? drawing.lineColor, 1, drawing.fillOpacity ?? legacyAlpha * drawing.lineOpacity)
    }
  }
  drawSegment(ctx, first[0].x, first[0].y, first[1].x, first[1].y)
  drawSegment(ctx, second[0].x, second[0].y, second[1].x, second[1].y)

  // The extras, each off on a new channel.
  const color = drawing.lineColor
  for (const [start, end] of edges) {
    const p = toScreen(frame, start)
    const q = toScreen(frame, end)
    drawLineEnd(ctx, drawing.leftEnd, q, p, color, drawing.lineWidth)
    drawLineEnd(ctx, drawing.rightEnd, p, q, color, drawing.lineWidth)
    if (drawing.priceLabels === true) drawEndPrices(ctx, start, end, p, q, color, context.precision)
  }
  const stats = Array.isArray(drawing.stats) ? drawing.stats : []
  if (stats.length > 0 && (context.isSelected() || context.isHovered())) {
    drawLineStats(ctx, frame, edges[0][0], edges[0][1], context.precision, stats, 'center', color)
  }
  const p = toScreen(frame, edges[0][0])
  const q = toScreen(frame, edges[0][1])
  drawLineText(ctx, p.x, p.y, q.x, q.y, drawing, { vertical: 'top', horizontal: 'left' })
}
