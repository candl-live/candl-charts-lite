/**
 * Tags on and beside the price scale that more than one layer draws.
 */
import { scaleFont } from '../../chart/themes'
import type { SurfaceFrame } from '../types'

/** A name label: the plot's (or the market's) name in a tag of `color`, its
 *  right edge on the price scale's, centred on `y`. */
export function drawNameTag(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, name: string, y: number, color: string, height: number): void {
  ctx.save()
  ctx.font = scaleFont(frame.settings.scaleTextSize - 1)
  const width = Math.ceil(ctx.measureText(name).width) + 10
  const top = Math.round(y - height / 2)
  ctx.fillStyle = color
  ctx.fillRect(frame.plotWidth - width, top, width, height)
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(name, frame.plotWidth - width + 5, Math.round(y))
  ctx.restore()
}

/** The right-most bar whose middle is on screen, of `count`; null: none. */
export function rightmostBarOnScreen(frame: Pick<SurfaceFrame, 'ts' | 'plotWidth'>, count: number): number | null {
  if (count === 0) return null
  const index = Math.min(count - 1, Math.floor(frame.ts.xToIndex(frame.plotWidth) - 0.5))
  return index >= 0 ? index : null
}

/** A tag on the scale drawn as an outline: the chart's background, a border
 *  and text in `colour` (a value read off the bars on screen, not the latest). */
export function drawOutlinedTag(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, y: number, height: number, colour: string, text: string, font: string): void {
  const left = frame.plotWidth + 1
  const width = frame.width - frame.plotWidth - 1
  ctx.save()
  ctx.fillStyle = frame.colors.bg
  ctx.fillRect(left, y - height / 2, width, height)
  ctx.strokeStyle = colour
  ctx.lineWidth = 1
  ctx.strokeRect(left + 0.5, y - height / 2 + 0.5, width - 1 - 2, height - 1)
  ctx.fillStyle = colour
  ctx.font = font
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, frame.plotWidth + 6, y)
  ctx.restore()
}
