// Helpers on drawings that need no layer: copying, moving, checking saved data.
import type { SurfaceFrame } from '../../surface/types'
import type { Drawing } from '../types'
import { isResolutionVisibility, isResolutionVisible } from '../types'
import { toolForDrawing, toolForStoredKind } from '../tools'
import { isIntervalVisibility, isIntervalVisible } from '../../chart/interval-visibility'
import { isColor } from '../../core/color'
import type { DrawingHistoryState } from './model'

/** Copied drawings, shared by every tab of this browser (drawing-layer paste). */
export const CLIPBOARD_KEY = 'candl.drawing-clipboard.v1'

/**
 * Pasted drawings that would land out of sight (copied on another market, at
 * its prices, or from a time scrolled away) move into the middle of the view
 * together, as one: price scaled by one ratio, so a box 0.5% tall on BTC is
 * 0.5% tall on ETH. Drawings on an indicator's pane keep their place.
 */
export function bringIntoView(copies: Drawing[], frame: SurfaceFrame): void {
  const lead = copies.find((copy) => copy.pane === undefined && isPoint((copy as { a?: unknown }).a)) as (Drawing & { a: { time: number; price: number } }) | undefined
  if (!lead) return
  const x = frame.timeToX(lead.a.time)
  const y = frame.priceToY(lead.a.price)
  const inView = x >= 0 && x <= frame.plotWidth && y >= frame.plotTop && y <= frame.plotTop + frame.plotHeight
  if (inView || !(lead.a.price > 0)) return
  const time = frame.xToTime(frame.plotWidth * 0.4)
  const price = frame.yToPrice(frame.plotTop + frame.plotHeight / 2)
  if (!Number.isFinite(time) || !(price > 0)) return
  const byRatio = { priceScale: { log: true } } as unknown as SurfaceFrame
  for (const copy of copies) {
    if (copy.pane !== undefined) continue
    moveDrawing(copy, cloneDrawing(copy), time - lead.a.time, price - lead.a.price, byRatio, lead.a.price)
  }
}

export function isPoint(value: unknown): value is { time: number; price: number } {
  return isObject(value) && typeof value.time === 'number' && typeof value.price === 'number'
}

/**
 * Moves `drawing` from `original` as its tool moves it: `deltaTime`, and
 * `deltaPrice` from `fromPrice` (where the pointer started). On a log scale an
 * equal price difference is a different distance on screen at each price, so
 * there every price the move shifts goes as far on screen as the pointer did
 * (one ratio for all), the channels' offsets with them: the drawing moves
 * whole instead of stretching.
 */
export function moveDrawing(drawing: Drawing, original: Drawing, deltaTime: number, deltaPrice: number, frame?: SurfaceFrame | null, fromPrice?: number): void {
  if (drawing.kind !== original.kind) return
  const tool = toolForDrawing(drawing)
  tool.move(drawing, original, deltaTime, deltaPrice)
  if (!frame?.priceScale?.log || fromPrice === undefined || !(fromPrice > 0)) return
  const ratio = (fromPrice + deltaPrice) / fromPrice
  if (!(ratio > 0) || !Number.isFinite(ratio) || ratio === 1) return
  // The prices a move shifts: those a move of one price unit shifts by one.
  const probe = cloneDrawing(original)
  tool.move(probe, original, 0, 1)
  scaleShiftedPrices(drawing, original, probe, ratio)
  const offset = (original as { offsetPrice?: unknown }).offsetPrice
  if (typeof offset === 'number') (drawing as { offsetPrice?: number }).offsetPrice = offset * ratio
}

/** Sets each number of `target` that `moved` has one above `original` to `original` × `ratio`. */
export function scaleShiftedPrices(target: unknown, original: unknown, moved: unknown, ratio: number): void {
  if (!isObject(target) || !isObject(original) || !isObject(moved)) return
  for (const key of Object.keys(original)) {
    const from = original[key]
    const shifted = moved[key]
    if (typeof from === 'number' && typeof shifted === 'number') {
      if (Math.abs(shifted - from - 1) < 1e-9) target[key] = from * ratio
    } else scaleShiftedPrices(target[key], from, shifted, ratio)
  }
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object'
}

export function drawCirclePlus(ctx: CanvasRenderingContext2D, cx: number, cy: number, color: string): void {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = 1.2
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.arc(cx, cy, 5.5, 0, Math.PI * 2)
  ctx.moveTo(cx - 2.75, cy)
  ctx.lineTo(cx + 2.75, cy)
  ctx.moveTo(cx, cy - 2.75)
  ctx.lineTo(cx, cy + 2.75)
  ctx.stroke()
  ctx.restore()
}

export function createId(): string {
  return typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `drawing-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

export function cloneDrawing<T extends Drawing>(drawing: T): T {
  return JSON.parse(JSON.stringify(drawing)) as T
}

/** Backfills defaults on drawings persisted before some of their fields existed
 *  (Elliott waves: degree and interval visibility). */
export function normalizeDrawing(drawing: Drawing): Drawing {
  const tool = toolForStoredKind(drawing.kind)
  return tool?.normalize ? tool.normalize(drawing) : drawing
}

export function cloneHistoryState(state: DrawingHistoryState): DrawingHistoryState {
  return {
    drawings: state.drawings.map((drawing) => cloneDrawing(drawing)),
    selectedId: state.selectedId,
    extraSelectedIds: state.extraSelectedIds ? [...state.extraSelectedIds] : undefined,
    ...(state.step === undefined ? {} : { step: state.step }),
  }
}

export function isBase(value: Record<string, unknown>): boolean {
  return typeof value.id === 'string'
    && (value.name === undefined || typeof value.name === 'string')
    && isColor(value.lineColor)
    && typeof value.lineOpacity === 'number'
    && typeof value.lineWidth === 'number'
    && (value.lineStyle === 'solid' || value.lineStyle === 'dashed' || value.lineStyle === 'dotted')
    && typeof value.locked === 'boolean'
    && (value.hidden === undefined || typeof value.hidden === 'boolean')
    && (value.pane === undefined || (typeof value.pane === 'string' && value.pane !== ''))
    && (value.group === undefined || isGroupRef(value.group))
    && (value.intervalVisibility === undefined || isIntervalVisibility(value.intervalVisibility))
    && (value.createdIntervalMs === undefined || (typeof value.createdIntervalMs === 'number' && Number.isFinite(value.createdIntervalMs)))
    && (value.resolutionVisibility === undefined || isResolutionVisibility(value.resolutionVisibility))
}

/** Whether canvas row `y` is on the price chart (not an indicator pane). */
export function inMain(frame: SurfaceFrame, y: number): boolean {
  return frame.plotHeight >= 1 && y >= frame.plotTop && y <= frame.plotTop + frame.plotHeight
}

/** Whether `drawing` shows on a chart at `intervalMs` under its own interval rules. */
export function isDrawingOnInterval(drawing: Drawing, intervalMs: number): boolean {
  if (drawing.resolutionVisibility) return isResolutionVisible(drawing.resolutionVisibility, intervalMs)
  return isIntervalVisible(drawing.intervalVisibility, drawing.createdIntervalMs, intervalMs)
}

export function isGroupRef(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false
  const group = value as Record<string, unknown>
  return typeof group.id === 'string' && group.id !== '' && typeof group.name === 'string'
}

export function isPersistedDrawing(value: unknown): value is Drawing {
  if (!value || typeof value !== 'object') return false
  const drawing = value as Record<string, unknown>
  if (!isBase(drawing)) return false
  return toolForStoredKind(drawing.kind)?.isPersisted(drawing) ?? false
}
