import { ensureContrast } from '../../chart/contrast'
import { formatPrice } from '../../chart/scales'
import type { Candle } from '../../core/types'
import type { SurfaceFrame } from '../../surface/types'
import type { PositionDrawing } from '../types'
import {
  drawSegment,
  isPoint,
  LINE_HIT_RADIUS,
  pointSegmentDistance,
  roundedRect,
  setLineStyle,
  shiftPoint,
  slotAt,
} from './shared'
import { autoField, dropInvalid, isBoolean, isColor, isOneOf, isOpacity, type FieldCheck } from './measure-smart-settings'
import { drawTag } from './smart-shared'
import type { DrawingToolModule, SettingsField, SettingsOption, SettingsRow, ToolSettings } from './types'

/** Sizing defaults: a drawing's Inputs override them. */
export const POSITION_ACCOUNT = 10_000
export const POSITION_RISK_PERCENT = 1
/** The theme's up and down: what the dialog shows for target and stop until
 *  they're picked (the chart draws the theme's own). */
export const POSITION_UP_COLOR = '#089981'
export const POSITION_DOWN_COLOR = '#F23645'
/** The zones' opacity at rest (the Target / Stop background's until set). */
const ZONE_OPACITY = 0.13

/** The money a trade risks, and its quantity (in lots when a lot size is set). */
export function positionSizing(drawing: PositionDrawing): { riskMoney: number; qty: number; units: number } {
  const account = drawing.accountSize ?? POSITION_ACCOUNT
  const riskInput = drawing.risk ?? POSITION_RISK_PERCENT
  const riskMoney = drawing.riskMode === 'money' ? riskInput : account * (riskInput / 100)
  const risk = Math.abs(drawing.a.price - drawing.stop)
  const units = risk > 0 ? riskMoney / risk : 0
  return { riskMoney, qty: drawing.lotSize === undefined ? units : units / drawing.lotSize, units }
}

/** Outcome of walking the candles inside a position box. */
export interface PositionOutcome {
  /** The first candle in the box that traded through the entry (or gapped
   *  across it): the trade starts there. Null while waiting for the entry. */
  entryTime: number | null
  /** Candles in the box, but none has reached the entry yet. */
  waiting: boolean
  /** 'target' | 'stop' once a candle in the trade touches that line. */
  hit: 'target' | 'stop' | null
  /** Time of the deciding candle (the highlight stops here). */
  hitTime: number | null
  /** Newest candle time inside the box while unresolved (live edge of the band). */
  lastInBoxTime: number | null
  /** Close of that candle — drives the live band height and live P&L. */
  lastInBoxClose: number | null
}

/**
 * Walk the candles that fall inside the box's time span, oldest first. The
 * trade starts at the first one that trades through the entry (its low to
 * high spans it, or it gaps across it from the candle before); from that one
 * on, the first to touch the stop or the target decides it. A bar that spans
 * BOTH lines counts as a stop hit — the conservative reading. Everything
 * after the deciding bar is out of the trade, so callers stop highlighting there.
 */
export function resolvePosition(drawing: PositionDrawing, candles: readonly Candle[]): PositionOutcome {
  const start = Math.min(drawing.a.time, drawing.b.time)
  const end = Math.max(drawing.a.time, drawing.b.time)
  const long = drawing.kind === 'long-position'
  // Binary search the first candle at/after the box start; series can be huge.
  let lo = 0
  let hi = candles.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (candles[mid].time < start) lo = mid + 1
    else hi = mid
  }
  const entry = drawing.a.price
  const outcome: PositionOutcome = { entryTime: null, waiting: false, hit: null, hitTime: null, lastInBoxTime: null, lastInBoxClose: null }
  for (let index = lo; index < candles.length; index += 1) {
    const candle = candles[index]
    if (candle.time > end) break
    if (outcome.entryTime === null) {
      const previous = index > 0 ? candles[index - 1] : null
      const through = candle.low <= entry && entry <= candle.high
      const gapped = previous !== null && ((previous.high < entry && candle.low > entry) || (previous.low > entry && candle.high < entry))
      if (!through && !gapped) {
        outcome.waiting = true
        continue
      }
      outcome.entryTime = candle.time
      outcome.waiting = false
    }
    outcome.lastInBoxTime = candle.time
    outcome.lastInBoxClose = candle.close
    const stopTouched = long ? candle.low <= drawing.stop : candle.high >= drawing.stop
    const targetTouched = long ? candle.high >= drawing.target : candle.low <= drawing.target
    if (stopTouched || targetTouched) {
      outcome.hit = stopTouched ? 'stop' : 'target'
      outcome.hitTime = candle.time
      break
    }
  }
  return outcome
}

/**
 * Long/Short position box. The candles INSIDE the box decide the story: while
 * none has touched a line, the zone price is in brightens and a band tracks
 * the live close; once a candle hits the stop or target, the trade is OVER —
 * the highlight freezes at that candle and the rest of the box goes quiet,
 * the way the usual position tools behave.
 */
function drawPosition(
  ctx: CanvasRenderingContext2D,
  frame: SurfaceFrame,
  drawing: PositionDrawing,
  candles: readonly Candle[],
  pricePrecision: number,
  selected: boolean,
): void {
  const left = Math.min(frame.timeToX(drawing.a.time), frame.timeToX(drawing.b.time))
  const right = Math.max(frame.timeToX(drawing.a.time), frame.timeToX(drawing.b.time))
  const width = Math.max(1, right - left)
  const entry = drawing.a.price
  const entryY = frame.priceToY(entry)
  const targetY = frame.priceToY(drawing.target)
  const stopY = frame.priceToY(drawing.stop)
  const long = drawing.kind === 'long-position'
  const sign = long ? 1 : -1

  const risk = Math.abs(entry - drawing.stop)
  const reward = Math.abs(drawing.target - entry)
  const rr = risk > 0 ? reward / risk : 0
  const { qty, units } = positionSizing(drawing)
  // Target and stop: the position's own green and red until picked (what
  // the dialog shows), whatever colours the candles are.
  const up = drawing.targetColor ?? POSITION_UP_COLOR
  const down = drawing.stopColor ?? POSITION_DOWN_COLOR
  const upFill = drawing.targetFillColor ?? up
  const downFill = drawing.stopFillColor ?? down

  const outcome = resolvePosition(drawing, candles)
  // Live only while unresolved AND the newest in-box candle is the newest
  // candle overall — a box fully in the past has nothing live about it.
  const newest = candles.length > 0 ? candles[candles.length - 1].time : null
  const live = outcome.hit === null && outcome.lastInBoxTime !== null && outcome.lastInBoxTime === newest
  const livePnl = live && outcome.lastInBoxClose !== null ? (outcome.lastInBoxClose - entry) * sign * units : null
  const winning = outcome.hit === 'target' || (livePnl !== null && livePnl > 0)
  const losing = outcome.hit === 'stop' || (livePnl !== null && livePnl < 0)

  // Base zones: the side the story favours lifts a little, the other dims.
  // A background's opacity is the zone's at rest; the lift and dim scale it.
  const neutral = outcome.hit === null && livePnl === null
  const zoneAlpha = (base: number, opacity: number | undefined): number => opacity === undefined ? base : (base * opacity) / ZONE_OPACITY
  const rewardAlpha = zoneAlpha(neutral ? 0.13 : winning ? 0.14 : 0.07, drawing.targetFillOpacity)
  const riskAlpha = zoneAlpha(neutral ? 0.13 : losing ? 0.14 : 0.07, drawing.stopFillOpacity)
  ctx.setLineDash([])
  ctx.globalAlpha = rewardAlpha
  ctx.fillStyle = upFill
  ctx.fillRect(left, Math.min(entryY, targetY), width, Math.abs(targetY - entryY))
  ctx.globalAlpha = riskAlpha
  ctx.fillStyle = downFill
  ctx.fillRect(left, Math.min(entryY, stopY), width, Math.abs(stopY - entryY))

  // Bright band: entry → outcome. Resolved: full height to the hit line, wide
  // only up to the deciding candle — nothing highlights past it. Unresolved:
  // follows the live close, wide up to the newest in-box candle.
  if (outcome.hit !== null || livePnl !== null) {
    const reachedPrice = outcome.hit === 'target'
      ? drawing.target
      : outcome.hit === 'stop'
        ? drawing.stop
        : (() => {
          const lastClose = outcome.lastInBoxClose as number
          const inReward = (lastClose - entry) * sign > 0
          const zoneEdge = inReward ? drawing.target : drawing.stop
          return Math.min(Math.max(lastClose, Math.min(entry, zoneEdge)), Math.max(entry, zoneEdge))
        })()
    const stopX = outcome.hit !== null && outcome.hitTime !== null
      ? Math.min(right, frame.timeToX(outcome.hitTime) + frame.ts.barSpacing() / 2)
      : right
    const reachedY = frame.priceToY(reachedPrice)
    const bandWidth = Math.max(1, stopX - left)
    ctx.globalAlpha = 0.26
    ctx.fillStyle = (reachedPrice - entry) * sign > 0 ? upFill : downFill
    ctx.fillRect(left, Math.min(entryY, reachedY), bandWidth, Math.abs(reachedY - entryY))
  }

  ctx.globalAlpha = drawing.lineOpacity
  ctx.lineWidth = drawing.lineWidth
  setLineStyle(ctx, drawing.lineStyle)
  ctx.strokeStyle = up
  drawSegment(ctx, left, targetY, right, targetY)
  ctx.strokeStyle = down
  drawSegment(ctx, left, stopY, right, stopY)
  ctx.setLineDash([])
  ctx.strokeStyle = drawing.lineColor
  drawSegment(ctx, left, entryY, right, entryY)

  if (drawing.priceLabels === true) {
    drawTag(ctx, frame, left - 4, targetY, formatPrice(drawing.target, pricePrecision), up, 'right')
    drawTag(ctx, frame, left - 4, entryY, formatPrice(entry, pricePrecision), drawing.lineColor, 'right')
    drawTag(ctx, frame, left - 4, stopY, formatPrice(drawing.stop, pricePrecision), down, 'right')
  }

  // Zone chips (numbers) appear only while the drawing is SELECTED (or
  // always, by its Always show stats), so the zones stay clean under candles.
  if (!(selected || drawing.alwaysShowStats === true) || width < 60) return
  drawPositionStats(ctx, frame, {
    left, right, entryY, targetY, stopY, long, entry, pricePrecision,
    reward, risk, rr, qty, account: drawing.accountSize ?? POSITION_ACCOUNT,
    rewardMoney: units * reward, riskMoney: units * risk,
    // The P&L in price, as is usual: it shows it: final once resolved, the
    // live close's while open, nothing yet while the entry hasn't filled.
    pnl: outcome.hit === 'target' ? reward : outcome.hit === 'stop' ? -risk : livePnl !== null ? livePnl / (units || 1) : 0,
    closed: outcome.hit !== null,
    qtyPrecision: drawing.qtyPrecision,
    compact: drawing.compactStats === true,
    up, down,
  })
}

export interface PositionStats {
  left: number
  right: number
  entryY: number
  targetY: number
  stopY: number
  long: boolean
  entry: number
  pricePrecision: number
  /** Distances from the entry, in price. */
  reward: number
  risk: number
  rr: number
  qty: number
  account: number
  rewardMoney: number
  riskMoney: number
  /** The P&L in price per unit (the usual "Open/Closed P&L"). */
  pnl: number
  closed: boolean
  qtyPrecision?: number
  compact: boolean
  up: string
  down: string
}

/** A number without trailing zeros, at most `decimals` places, no grouping (the usual amounts and ratios). */
function plain(value: number, decimals: number): string {
  return String(Number(value.toFixed(decimals)))
}

/** The three stats labels, worded and placed as is usual: it does: the
 *  target's above the box and the stop's below it (mirrored for a short),
 *  each centred on the box; the P&L, quantity and ratio inside the box, just
 *  past the entry on the stop's side. */
export function positionStatsText(stats: Omit<PositionStats, 'left' | 'right' | 'entryY' | 'targetY' | 'stopY' | 'up' | 'down'>): { target: string; stop: string; middle: string[] } {
  const tick = Math.pow(10, -stats.pricePrecision)
  const distance = (value: number): string => {
    const percent = stats.entry > 0 ? (value / stats.entry) * 100 : 0
    const ticks = Math.round(value / tick).toLocaleString('en-US')
    return `${formatPrice(value, stats.pricePrecision)} (${percent.toFixed(3)}%) ${ticks}`
  }
  const qty = stats.qtyPrecision !== undefined
    ? stats.qty.toFixed(stats.qtyPrecision)
    : stats.qty >= 100 ? String(Math.round(stats.qty)) : plain(stats.qty, 3)
  const pnl = `${stats.pnl < 0 ? '-' : ''}${formatPrice(Math.abs(stats.pnl), stats.pricePrecision)}`
  const ratio = plain(stats.rr, 2)
  const targetAmount = plain(stats.account + stats.rewardMoney, 2)
  const stopAmount = plain(stats.account - stats.riskMoney, 2)
  if (stats.compact) {
    return {
      target: `${distance(stats.reward)}, ${targetAmount}`,
      stop: `${distance(stats.risk)}, ${stopAmount}`,
      middle: [`${pnl}, ${qty}, ${ratio}`],
    }
  }
  return {
    target: `Target: ${distance(stats.reward)}, Amount: ${targetAmount}`,
    stop: `Stop: ${distance(stats.risk)}, Amount: ${stopAmount}`,
    middle: [`${stats.closed ? 'Closed' : 'Open'} P&L: ${pnl}, Qty: ${qty}`, `Risk/reward ratio: ${ratio}`],
  }
}

const STATS_FONT = '400 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
const STATS_LINE = 16
const STATS_PAD_X = 8
const STATS_PAD_Y = 4
const STATS_GAP = 6
const STATS_NEUTRAL = '#787B86'

function drawPositionStats(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, stats: PositionStats): void {
  const text = positionStatsText(stats)
  ctx.save()
  ctx.font = STATS_FONT
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.setLineDash([])
  ctx.globalAlpha = 1
  const centre = (stats.left + stats.right) / 2
  const pill = (lines: string[], fill: string, top: number): void => {
    const width = Math.max(...lines.map((line) => ctx.measureText(line).width)) + STATS_PAD_X * 2
    const height = lines.length * STATS_LINE + STATS_PAD_Y * 2
    const x = Math.max(4, Math.min(centre - width / 2, frame.plotWidth - width - 4))
    const y = Math.max(frame.plotTop + 2, Math.min(top, frame.plotTop + frame.plotHeight - height - 2))
    // White text, as the usual; the fill takes a deeper shade when
    // needed so it reads (as the price tags do).
    ctx.fillStyle = ensureContrast(fill, '#ffffff')
    roundedRect(ctx, x, y, width, height, 4)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    lines.forEach((line, index) => ctx.fillText(line, x + width / 2, y + STATS_PAD_Y + STATS_LINE * index + STATS_LINE / 2 + 0.5))
  }
  const oneLine = STATS_LINE + STATS_PAD_Y * 2
  const middleHeight = text.middle.length * STATS_LINE + STATS_PAD_Y * 2
  // Target outside the box on its side, stop outside on the other.
  pill([text.target], stats.up, stats.long ? stats.targetY - STATS_GAP - oneLine : stats.targetY + STATS_GAP)
  pill([text.stop], stats.down, stats.long ? stats.stopY + STATS_GAP : stats.stopY - STATS_GAP - oneLine)
  // The middle one sits just past the entry on the stop's side; a stop zone
  // too thin to hold it puts it on the target's side instead.
  const stopSideRoom = Math.abs(stats.stopY - stats.entryY) - STATS_GAP * 2
  const stopSideDown = stats.long
  const down = stopSideRoom >= middleHeight ? stopSideDown : !stopSideDown
  const fill = stats.pnl > 0 ? stats.up : stats.pnl < 0 ? stats.down : STATS_NEUTRAL
  pill(text.middle, fill, down ? stats.entryY + STATS_GAP : stats.entryY - STATS_GAP - middleHeight)
  ctx.restore()
}

/**
 * The long and short position tools: the same box, mirrored. One press places
 * the whole trade — the box about a fifth of the chart wide, the stop 5% of
 * the visible prices from the entry and the target twice as far (a 2R trade);
 * its target and stop zones are then dragged into place (it lands selected,
 * handles showing).
 */
export function createPositionTool(
  kind: PositionDrawing['kind'],
  label: string,
  icon: string,
): DrawingToolModule<PositionDrawing> {
  return {
    kind,
    label,
    icon,
    placement: 'press',

    create(base, point, context) {
      const position: PositionDrawing = { ...base, kind, a: point, b: { ...point }, target: point.price, stop: point.price }
      const frame = context.frame
      if (!frame) return position
      const width = Math.max(90, Math.min(260, frame.plotWidth * 0.18))
      const risk = Math.abs(frame.yToPrice(0) - frame.yToPrice(frame.plotHeight)) * 0.05
      const sign = kind === 'long-position' ? 1 : -1
      return {
        ...position,
        b: { time: slotAt(frame, context.x + width).time, price: point.price },
        target: point.price + sign * risk * 2,
        stop: point.price - sign * risk,
      }
    },

    // Positions are placed whole in one press, never drafted.
    updateDraft() {},

    hasSize(drawing, frame) {
      return Math.abs(frame.priceToY(drawing.target) - frame.priceToY(drawing.stop)) >= 8
        && Math.abs(frame.timeToX(drawing.b.time) - frame.timeToX(drawing.a.time)) >= 4
    },

    axisTimes: (drawing) => [drawing.a.time, drawing.b.time],
    render(ctx, frame, drawing, context) {
      drawPosition(ctx, frame, drawing, context.candles, context.precision, context.isSelected())
    },

    handles(drawing, frame) {
      const mid = (frame.timeToX(drawing.a.time) + frame.timeToX(drawing.b.time)) / 2
      const entryY = frame.priceToY(drawing.a.price)
      return [
        { x: frame.timeToX(drawing.a.time), y: entryY, role: 'a' },
        { x: frame.timeToX(drawing.b.time), y: entryY, role: 'b' },
        { x: mid, y: frame.priceToY(drawing.target), role: 'target' },
        { x: mid, y: frame.priceToY(drawing.stop), role: 'stop' },
      ]
    },

    dragHandle(drawing, _original, role, point) {
      const sign = drawing.kind === 'long-position' ? 1 : -1
      if (role === 'a') {
        // The entry handle: horizontal drag moves the start, vertical drag
        // moves the whole entry line (both ends stay at one price).
        drawing.a = { time: point.time, price: point.price }
        drawing.b = { ...drawing.b, price: point.price }
      } else if (role === 'b') {
        // The right edge only stretches the box: the trade plan (entry, and
        // with it R) stays put, whatever the pointer's height or the magnet.
        drawing.b = { time: point.time, price: drawing.a.price }
      } else if (role === 'target') {
        drawing.target = sign > 0 ? Math.max(point.price, drawing.a.price) : Math.min(point.price, drawing.a.price)
      } else if (role === 'stop') {
        drawing.stop = sign > 0 ? Math.min(point.price, drawing.a.price) : Math.max(point.price, drawing.a.price)
      }
    },

    move(drawing, original, deltaTime, deltaPrice) {
      drawing.a = shiftPoint(original.a, deltaTime, deltaPrice)
      drawing.b = shiftPoint(original.b, deltaTime, deltaPrice)
      drawing.target = original.target + deltaPrice
      drawing.stop = original.stop + deltaPrice
    },

    hitTest(drawing, frame, x, y) {
      const left = Math.min(frame.timeToX(drawing.a.time), frame.timeToX(drawing.b.time))
      const right = Math.max(frame.timeToX(drawing.a.time), frame.timeToX(drawing.b.time))
      const ys = [frame.priceToY(drawing.target), frame.priceToY(drawing.a.price), frame.priceToY(drawing.stop)]
      const top = Math.min(...ys)
      const bottom = Math.max(...ys)
      const lineHit = ys.some((lineY) => pointSegmentDistance(x, y, left, lineY, right, lineY) <= LINE_HIT_RADIUS)
      return lineHit || (x >= left && x <= right && y >= top && y <= bottom)
    },

    isPersisted(value) {
      return isPoint(value.a)
        && isPoint(value.b)
        && typeof value.target === 'number' && Number.isFinite(value.target)
        && typeof value.stop === 'number' && Number.isFinite(value.stop)
    },

    normalize(drawing) {
      return dropInvalid(drawing, FIELD_CHECKS)
    },

    settings: POSITION_SETTINGS,
  }
}

// ----- settings ---------------------------------------------------------------------

/** Keeps a target or stop on its side of the entry, as dragging its handle does. */
function sided(drawing: PositionDrawing, price: number, line: 'target' | 'stop'): number {
  const above = (drawing.kind === 'long-position') === (line === 'target')
  return above ? Math.max(price, drawing.a.price) : Math.min(price, drawing.a.price)
}

/** Moves the entry line, the target and stop with it (their distances kept). */
function setEntryPrice(drawing: PositionDrawing, price: number): void {
  const shift = price - drawing.a.price
  drawing.a = { ...drawing.a, price }
  drawing.b = { ...drawing.b, price }
  drawing.target += shift
  drawing.stop += shift
}

/** A price input: per drawing, like its points, so never in a template. */
function priceRow(id: string, label: string, value: SettingsField<PositionDrawing, number>): SettingsRow<PositionDrawing> {
  return { type: 'number', id, label, value, step: 0.01, price: true, template: false }
}

export const QTY_PRECISION_OPTIONS: readonly SettingsOption[] = [
  { value: 'auto', label: 'Default' },
  ...Array.from({ length: 9 }, (_, digits) => ({ value: digits, label: String(digits) })),
]

/**
 * The usual Long / Short Position dialog, as far as the the default box goes: the
 * sizing inputs, the three prices (moving the entry carries the target and
 * stop with it, as is usual: it keeps their distances in ticks), and the
 * lines, colours, zones and stats.
 */
export const POSITION_SETTINGS: ToolSettings<PositionDrawing> = {
  inputs: [
    { type: 'number', id: 'account-size', label: 'Account size', value: autoField('accountSize', () => POSITION_ACCOUNT), min: 1, step: 100, default: POSITION_ACCOUNT },
    { type: 'number', id: 'lot-size', label: 'Lot size', value: autoField('lotSize', () => 1), min: 0.000001, step: 1, default: 1 },
    {
      // Before Risk, so a template's risk lands after its unit has converted the old one.
      type: 'select',
      id: 'risk-mode',
      label: 'Risk display mode',
      value: {
        get: (drawing) => drawing.riskMode ?? 'percent',
        set: (drawing, value) => {
          const from = drawing.riskMode ?? 'percent'
          if (value === from || (value !== 'percent' && value !== 'money')) return
          // The same risk in the other unit, as is usual: it converts it.
          const account = drawing.accountSize ?? POSITION_ACCOUNT
          const risk = drawing.risk ?? POSITION_RISK_PERCENT
          drawing.risk = value === 'money' ? (account * risk) / 100 : (risk / account) * 100
          if (value === 'percent') delete drawing.riskMode
          else drawing.riskMode = value
        },
      },
      options: [{ value: 'percent', label: 'Percent' }, { value: 'money', label: 'Money' }],
      default: 'percent',
    },
    { type: 'number', id: 'risk', label: 'Risk', value: autoField('risk', () => POSITION_RISK_PERCENT), min: 0, step: 0.1, default: POSITION_RISK_PERCENT },
    priceRow('entry-price', 'Entry price', { get: (drawing) => drawing.a.price, set: setEntryPrice }),
    priceRow('profit-price', 'Profit level price', {
      get: (drawing) => drawing.target,
      set: (drawing, price) => {
        drawing.target = sided(drawing, price, 'target')
      },
    }),
    priceRow('stop-price', 'Stop level price', {
      get: (drawing) => drawing.stop,
      set: (drawing, price) => {
        drawing.stop = sided(drawing, price, 'stop')
      },
    }),
    {
      type: 'select',
      id: 'qty-precision',
      label: 'Qty precision',
      value: {
        get: (drawing) => drawing.qtyPrecision ?? 'auto',
        set: (drawing, value) => {
          if (typeof value === 'number') drawing.qtyPrecision = value
          else delete drawing.qtyPrecision
        },
      },
      options: QTY_PRECISION_OPTIONS,
      default: 'auto',
    },
  ],
  style: [
    // The stand-in's 'line' row, and its toolbar: the entry line's colour,
    // the target and stop lines' width and style.
    { type: 'line', id: 'line', label: 'Lines' },
    { type: 'color', id: 'target-color', label: 'Target colour', color: autoField('targetColor', () => POSITION_UP_COLOR) },
    {
      type: 'fill',
      id: 'target-background',
      label: 'Target background',
      fields: {
        color: autoField('targetFillColor', (drawing) => drawing.targetColor ?? POSITION_UP_COLOR),
        opacity: autoField('targetFillOpacity', () => ZONE_OPACITY),
      },
      toolbar: false,
    },
    { type: 'color', id: 'stop-color', label: 'Stop colour', color: autoField('stopColor', () => POSITION_DOWN_COLOR) },
    {
      type: 'fill',
      id: 'stop-background',
      label: 'Stop background',
      fields: {
        color: autoField('stopFillColor', (drawing) => drawing.stopColor ?? POSITION_DOWN_COLOR),
        opacity: autoField('stopFillOpacity', () => ZONE_OPACITY),
      },
      toolbar: false,
    },
    { type: 'checkbox', id: 'compact-stats', label: 'Compact stats mode', value: 'compactStats' },
    { type: 'checkbox', id: 'always-show-stats', label: 'Always show stats', value: 'alwaysShowStats' },
    { type: 'checkbox', id: 'price-labels', label: 'Price labels', value: 'priceLabels' },
  ],
  // The entry (price and bar: the entry line keeps one price) and the box's end (bar).
  coordinates: {
    get: (drawing) => [{ time: drawing.a.time, price: drawing.a.price }, { time: drawing.b.time }],
    set: (drawing, index, point) => {
      if (index === 0) {
        if (point.time !== undefined) drawing.a = { ...drawing.a, time: point.time }
        if (point.price !== undefined) setEntryPrice(drawing, point.price)
      } else if (index === 1 && point.time !== undefined) {
        drawing.b = { ...drawing.b, time: point.time }
      }
    },
  },
}


const FIELD_CHECKS: Record<string, FieldCheck> = {
  accountSize: (value) => typeof value === 'number' && Number.isFinite(value) && value > 0,
  lotSize: (value) => typeof value === 'number' && Number.isFinite(value) && value > 0,
  risk: (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0,
  riskMode: isOneOf(['percent', 'money']),
  qtyPrecision: (value) => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 8,
  targetColor: isColor,
  stopColor: isColor,
  targetFillColor: isColor,
  targetFillOpacity: isOpacity,
  stopFillColor: isColor,
  stopFillOpacity: isOpacity,
  compactStats: isBoolean,
  alwaysShowStats: isBoolean,
  priceLabels: isBoolean,
}
