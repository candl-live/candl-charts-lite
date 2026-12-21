import type { Candle } from '../core/types'
import type { PriceScale } from '../chart/scales'
import { blend, ensureContrast, fillTextWithHalo } from '../chart/contrast'
import { FONT_FAMILY } from '../chart/themes'
import type { SurfaceFrame } from '../surface/types'
import type { IndicatorBox, IndicatorLabel, IndicatorLine, IndicatorMarker, IndicatorShapes, TextSize } from './types'
import type { drawTables } from './table-render'
import { TEXT_PX, textFont } from './text-size'

const DASH: Record<IndicatorLine['dash'], number[]> = { solid: [], dashed: [5, 4], dotted: [1, 3] }

/**
 * What draws tables. Only scripts make tables, so it comes with the script
 * runtime (a chunk fetched later): the indicator layer hands it over with the
 * runtime, and nothing a page downloads first grows for it.
 */
let tableDrawer: typeof drawTables | null = null

export function setTableDrawer(drawer: typeof drawTables): void {
  tableDrawer = drawer
}

/**
 * Draws an indicator's shapes (markers, lines, labels, boxes), culled to the
 * visible bars. `candles` places above/below markers on overlay indicators;
 * in a sub-pane those markers need an explicit price.
 */
export function drawShapes(
  ctx: CanvasRenderingContext2D,
  shapes: IndicatorShapes,
  frame: SurfaceFrame,
  scale: PriceScale,
  from: number,
  to: number,
  candles: readonly Candle[] | null,
  plotWidth: number,
  /** The pane's top and height: where its tables are pinned. Unset: no tables are drawn.
   *  `main`: the price chart, whose bottom left the CandL logo holds. */
  area?: { top: number; height: number; main?: boolean },
): void {
  ctx.save()
  for (const box of shapes.boxes) {
    if (Math.max(box.i1, box.i2) < from - 1 || Math.min(box.i1, box.i2) > to + 1) continue
    drawBox(ctx, box, frame, scale)
  }
  for (const line of shapes.lines) {
    const visible = line.extend !== 'none' || (Math.max(line.i1, line.i2) >= from - 1 && Math.min(line.i1, line.i2) <= to + 1)
    if (visible) drawLine(ctx, line, frame, scale, plotWidth)
  }
  for (const marker of shapes.markers) {
    if (marker.index < from - 1 || marker.index > to + 1) continue
    drawMarker(ctx, marker, frame, scale, candles)
  }
  for (const label of shapes.labels) {
    if (label.index < from - 1 || label.index > to + 1) continue
    drawLabel(ctx, label, frame.ts.centerX(label.index), scale.priceToY(label.price), frame.colors.bg)
  }
  // Last, over everything else the indicator drew: they hold readings, not marks on bars.
  if (area && tableDrawer && shapes.tables?.length) tableDrawer(ctx, shapes.tables, { left: frame.coveredLeft ?? 0, top: area.top, width: plotWidth - (frame.coveredLeft ?? 0), height: area.height, ...(area.main ? { logo: true } : {}) }, frame.colors)
  ctx.restore()
}

function drawBox(ctx: CanvasRenderingContext2D, box: IndicatorBox, frame: SurfaceFrame, scale: PriceScale): void {
  const x1 = frame.ts.centerX(Math.min(box.i1, box.i2))
  const x2 = frame.ts.centerX(Math.max(box.i1, box.i2))
  const y1 = scale.priceToY(Math.max(box.p1, box.p2))
  const y2 = scale.priceToY(Math.min(box.p1, box.p2))
  if (box.fill) {
    ctx.globalAlpha = box.fillOpacity
    ctx.fillStyle = box.fill
    ctx.fillRect(x1, y1, x2 - x1, y2 - y1)
    ctx.globalAlpha = 1
  }
  if (box.border) {
    ctx.strokeStyle = box.border
    ctx.lineWidth = 1
    ctx.setLineDash([])
    ctx.strokeRect(Math.round(x1) + 0.5, Math.round(y1) + 0.5, Math.round(x2 - x1), Math.round(y2 - y1))
  }
  if (box.text) {
    ctx.font = textFont(box.textSize)
    // Script colours are anyone's choice: shade the text until it reads on the box.
    const behind = box.fill ? blend(box.fill, frame.colors.bg, box.fillOpacity) : frame.colors.bg
    ctx.fillStyle = ensureContrast(box.textColor ?? box.border ?? frame.colors.text, behind)
    const align = box.textAlign ?? 'left'
    const valign = box.textValign ?? 'top'
    ctx.textAlign = align
    ctx.textBaseline = valign
    const x = align === 'left' ? x1 + 4 : align === 'right' ? x2 - 4 : (x1 + x2) / 2
    const y = valign === 'top' ? y1 + 3 : valign === 'bottom' ? y2 - 3 : (y1 + y2) / 2
    fillTextWithHalo(ctx, box.text, x, y, behind)
  }
}

function drawLine(ctx: CanvasRenderingContext2D, line: IndicatorLine, frame: SurfaceFrame, scale: PriceScale, plotWidth: number): void {
  let x1 = frame.ts.centerX(line.i1)
  let y1 = scale.priceToY(line.p1)
  let x2 = frame.ts.centerX(line.i2)
  let y2 = scale.priceToY(line.p2)
  if (line.extend !== 'none' && x2 !== x1) {
    const slope = (y2 - y1) / (x2 - x1)
    const [left, right] = x1 <= x2 ? ['left', 'right'] : ['right', 'left']
    if (line.extend === left || line.extend === 'both') {
      const x = x1 <= x2 ? 0 : plotWidth
      y1 += slope * (x - x1)
      x1 = x
    }
    if (line.extend === right || line.extend === 'both') {
      const x = x1 <= x2 ? plotWidth : 0
      y2 += slope * (x - x2)
      x2 = x
    }
  }
  ctx.strokeStyle = line.color
  ctx.lineWidth = line.width
  ctx.setLineDash(DASH[line.dash])
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.stroke()
  ctx.setLineDash([])
}

function drawMarker(ctx: CanvasRenderingContext2D, marker: IndicatorMarker, frame: SurfaceFrame, scale: PriceScale, candles: readonly Candle[] | null): void {
  const size = Math.max(6, Math.min(12, frame.ts.barSpacing() * 0.7))
  const gap = 4
  const x = frame.ts.centerX(marker.index)
  const candle = candles?.[marker.index]
  let y: number
  if (marker.position === 'price' && marker.price !== undefined) y = scale.priceToY(marker.price)
  else if (marker.position === 'above' && candle) y = scale.priceToY(candle.high) - gap - size / 2
  else if (marker.position === 'below' && candle) y = scale.priceToY(candle.low) + gap + size / 2
  else if (marker.price !== undefined) y = scale.priceToY(marker.price)
  else return
  const half = size / 2
  // A fill (strategy trades): the arrow's tip is on the price, an up arrow under it and a down arrow over it.
  const pointsUp = marker.shape === 'arrowUp' || marker.shape === 'triangleUp'
  if (marker.tip === true && marker.position === 'price') y += pointsUp ? half : -half
  const textBelow = marker.position === 'below' || (marker.tip === true && pointsUp)
  ctx.fillStyle = marker.color
  ctx.strokeStyle = marker.color
  ctx.lineWidth = 1.5
  ctx.beginPath()
  switch (marker.shape) {
    case 'triangleUp':
    case 'arrowUp':
      ctx.moveTo(x, y - half)
      ctx.lineTo(x + half, y + half)
      ctx.lineTo(x - half, y + half)
      ctx.closePath()
      ctx.fill()
      break
    case 'triangleDown':
    case 'arrowDown':
      ctx.moveTo(x, y + half)
      ctx.lineTo(x + half, y - half)
      ctx.lineTo(x - half, y - half)
      ctx.closePath()
      ctx.fill()
      break
    case 'circle':
      ctx.arc(x, y, half * 0.8, 0, Math.PI * 2)
      ctx.fill()
      break
    case 'square':
      ctx.fillRect(x - half * 0.8, y - half * 0.8, half * 1.6, half * 1.6)
      break
    case 'diamond':
      ctx.moveTo(x, y - half)
      ctx.lineTo(x + half, y)
      ctx.lineTo(x, y + half)
      ctx.lineTo(x - half, y)
      ctx.closePath()
      ctx.fill()
      break
    case 'cross':
      ctx.moveTo(x - half, y)
      ctx.lineTo(x + half, y)
      ctx.moveTo(x, y - half)
      ctx.lineTo(x, y + half)
      ctx.stroke()
      break
    case 'flag':
      // A pole, and a pennant flying from its top.
      ctx.moveTo(x - half * 0.6, y + half)
      ctx.lineTo(x - half * 0.6, y - half)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(x - half * 0.6, y - half)
      ctx.lineTo(x + half, y - half * 0.4)
      ctx.lineTo(x - half * 0.6, y + half * 0.2)
      ctx.closePath()
      ctx.fill()
      break
    case 'char':
      // plotchar's character, in the marker's place and color.
      ctx.font = `${Math.round(size + 2)}px ${FONT_FAMILY}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(marker.char ?? '●', x, y)
      break
    case 'labelUp':
    case 'labelDown':
      drawLabel(ctx, {
        index: marker.index,
        price: 0,
        text: marker.text ?? '',
        color: marker.color,
        textColor: marker.textColor ?? '#ffffff',
        anchor: marker.shape === 'labelUp' ? 'below' : 'above',
        ...(marker.textSize ? { textSize: marker.textSize } : {}),
      }, x, marker.shape === 'labelUp' ? y - half : y + half, frame.colors.bg)
      return
  }
  if (marker.text) {
    ctx.font = textFont(marker.textSize)
    ctx.fillStyle = ensureContrast(marker.textColor ?? marker.color, frame.colors.bg)
    ctx.textAlign = 'center'
    ctx.textBaseline = textBelow ? 'top' : 'bottom'
    fillTextWithHalo(ctx, marker.text, x, textBelow ? y + half + 3 : y - half - 3, frame.colors.bg)
  }
}

/** A filled tag with a pointer toward its point (the usual label style). */
function drawLabel(ctx: CanvasRenderingContext2D, label: IndicatorLabel, x: number, y: number, background: string): void {
  ctx.font = textFont(label.textSize)
  const { lines, textWidth } = labelLayout(ctx, label.text, label.textSize)
  const width = textWidth + 10
  const lineHeight = TEXT_PX[label.textSize ?? 'normal'] + 3
  const height = lines.length * lineHeight + 6
  const pointer = label.anchor === 'center' ? 0 : 5
  let left = x - width / 2
  let top = y - height / 2
  if (label.anchor === 'above') top = y - pointer - height
  else if (label.anchor === 'below') top = y + pointer
  else if (label.anchor === 'left') left = x - pointer - width
  else if (label.anchor === 'right') left = x + pointer
  ctx.fillStyle = label.color
  ctx.beginPath()
  ctx.roundRect(left, top, width, height, 3)
  if (label.anchor === 'above') {
    ctx.moveTo(x - 4, top + height)
    ctx.lineTo(x, y)
    ctx.lineTo(x + 4, top + height)
  } else if (label.anchor === 'below') {
    ctx.moveTo(x - 4, top)
    ctx.lineTo(x, y)
    ctx.lineTo(x + 4, top)
  }
  ctx.fill()
  // The tag may be see-through (Auto Fib's are fully clear): read the text
  // against the tag as it looks over the chart.
  ctx.fillStyle = labelTextColor(label.textColor, label.color, background)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  lines.forEach((line, k) => ctx.fillText(line, left + width / 2, top + 3 + k * lineHeight))
}

/** How many label texts and colour pairs are remembered before the oldest half is let go. */
const LABEL_CACHE = 2_000

/** Everything of a Map past `LABEL_CACHE` entries but its newest half. */
function trim<V>(cache: Map<string, V>): void {
  if (cache.size <= LABEL_CACHE) return
  let drop = cache.size - LABEL_CACHE / 2
  for (const key of cache.keys()) {
    if (drop-- <= 0) break
    cache.delete(key)
  }
}

const labelLayouts = new Map<string, { lines: string[]; textWidth: number }>()

/** A label's lines (six at most) and the width of its widest, measured once per text and size: labels are drawn every frame, their text rarely changes. */
function labelLayout(ctx: CanvasRenderingContext2D, text: string, size: TextSize | undefined): { lines: string[]; textWidth: number } {
  const key = size && size !== 'normal' ? `${size}\u0000${text}` : text
  let layout = labelLayouts.get(key)
  if (!layout) {
    const lines = text.split('\n').slice(0, 6)
    let textWidth = 0
    for (const line of lines) textWidth = Math.max(textWidth, ctx.measureText(line).width)
    layout = { lines, textWidth }
    labelLayouts.set(key, layout)
    trim(labelLayouts)
  }
  return layout
}

const labelTextColors = new Map<string, string>()

/** The text colour that reads on a tag of `color` over `background`, worked out once per combination. */
function labelTextColor(textColor: string, color: string, background: string): string {
  const key = `${textColor}|${color}|${background}`
  let found = labelTextColors.get(key)
  if (found === undefined) {
    found = ensureContrast(textColor, blend(color, background, 1))
    labelTextColors.set(key, found)
    trim(labelTextColors)
  }
  return found
}
