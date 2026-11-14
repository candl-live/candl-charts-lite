import type { ChartSettings } from './themes'

/**
 * The symbol watermark: large faint text behind the price chart, in
 * the usual layout. "BTCUSDT, 1H" on the first line, then the market's
 * name and exchange, then any text of the user's own; each part can be
 * switched off, and the block sized, placed and coloured in chart settings.
 */

/** What the chart is showing, for its watermark. */
export interface WatermarkInfo {
  symbol: string
  interval: string
  description: string
  exchange: string
}

export interface WatermarkLine {
  text: string
  /** The headline (symbol and interval), drawn largest. */
  head: boolean
}

/** The lines the settings ask for; none when the watermark is off or empty. */
export function watermarkLines(settings: ChartSettings, info: WatermarkInfo): WatermarkLine[] {
  if (!settings.watermark) return []
  const lines: WatermarkLine[] = []
  const head = [settings.watermarkSymbol ? info.symbol : '', settings.watermarkInterval ? info.interval : ''].filter(Boolean).join(', ')
  if (head) lines.push({ text: head, head: true })
  const sub = [settings.watermarkDescription ? info.description : '', settings.watermarkExchange ? info.exchange : ''].filter(Boolean).join(' · ')
  if (sub) lines.push({ text: sub, head: false })
  const own = settings.watermarkText.trim()
  if (own) lines.push({ text: own, head: false })
  return lines
}

/** The headline's font size for each watermark size. */
const HEAD_SIZE = { small: 32, medium: 54, large: 80 } as const
const MARGIN = 18
/** Clear of the OHLC line and the indicator legends in the top corners. */
const TOP_CLEARANCE = 64
/** Clear of a logo in the bottom-left corner (and level with it on the right). */
const BOTTOM_CLEARANCE = 52

/**
 * Draws the watermark inside the price chart's rows (`top`, `height`), never
 * wider than most of the chart: the headline shrinks to fit.
 */
export function drawWatermark(
  ctx: CanvasRenderingContext2D,
  lines: readonly WatermarkLine[],
  settings: ChartSettings,
  color: string,
  area: { width: number; top: number; height: number; left?: number },
): void {
  if (lines.length === 0 || area.height < 40 || area.width < 80) return
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, area.top, area.width, area.height)
  ctx.clip()
  const font = (size: number, head: boolean): string => `${head ? 600 : 500} ${Math.round(size)}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`
  // The headline fits within 80% of the chart's width (and a third of its height).
  let headSize = Math.min(HEAD_SIZE[settings.watermarkSize], area.height / 3)
  const widest = (size: number): number => Math.max(...lines.map((line) => {
    ctx.font = font(line.head ? size : Math.max(11, size * 0.34), line.head)
    return ctx.measureText(line.text).width
  }))
  const room = area.width * 0.8
  const measured = widest(headSize)
  if (measured > room) headSize *= room / measured
  const subSize = Math.max(11, headSize * 0.34)
  const sizes = lines.map((line) => (line.head ? headSize : subSize))
  const gaps = lines.map((line, index) => (index === 0 ? 0 : line.head || lines[index - 1].head ? headSize * 0.18 : subSize * 0.35))
  const blockHeight = sizes.reduce((sum, size, index) => sum + size + gaps[index], 0)

  const position = settings.watermarkPosition
  const left = position.endsWith('left')
  const right = position.endsWith('right')
  // On the left it lines up with the OHLC line, clear of the drawing toolbar.
  const x = left ? Math.max(MARGIN, area.left ?? 0) : right ? area.width - MARGIN : area.width / 2
  let y = position.startsWith('top')
    ? area.top + TOP_CLEARANCE
    : position.startsWith('bottom')
      ? area.top + area.height - BOTTOM_CLEARANCE - blockHeight
      : area.top + (area.height - blockHeight) / 2

  ctx.globalAlpha = settings.watermarkOpacity
  ctx.fillStyle = color
  ctx.textAlign = left ? 'left' : right ? 'right' : 'center'
  ctx.textBaseline = 'top'
  lines.forEach((line, index) => {
    y += gaps[index]
    ctx.font = font(sizes[index], line.head)
    ctx.fillText(line.text, x, y)
    y += sizes[index]
  })
  ctx.restore()
}
