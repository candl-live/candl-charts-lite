import { ensureContrast } from '../../chart/contrast'
import { scaleFont } from '../../chart/themes'
import type { SurfaceFrame } from '../../surface/types'
import type { IndicatorOutput } from '../types'
import { opaque } from '../style'
import { drawOutlinedTag } from '../../surface/layers/axis-tags'

export interface ValueTag {
  y: number
  color: string
  text: string
  /** The plot's name, for its name label beside the tag. */
  name?: string
  /** Read off the right-most bar on screen, not the latest: an outline, not a solid tag. */
  outlined?: boolean
}

export const VALUE_TAG_HEIGHT = 16

/** A value tag's colour: the plot's (a histogram's by the sign of its last bar),
 *  deep enough for white text, and solid. */
export function tagColour(output: IndicatorOutput, value: number, lastBar: number): string {
  const own = output.colors?.[Math.min(lastBar, output.values.length - 1)]
    ?? (output.style === 'histogram' ? (value >= 0 ? output.upColor : output.downColor) : undefined)
    ?? output.color
  return ensureContrast(opaque(own), '#ffffff')
}

/** Tags moved apart so none covers another (or `avoid`, the live price tag),
 *  kept inside their axis between `top` and `bottom`. */
export function spreadTags(tags: readonly ValueTag[], top: number, bottom: number, avoid: { top: number; bottom: number } | null, height = VALUE_TAG_HEIGHT): ValueTag[] {
  const half = height / 2
  const sorted = tags.map((tag) => ({ ...tag })).sort((a, b) => a.y - b.y)
  for (let index = 0; index < sorted.length; index += 1) {
    let y = Math.max(sorted[index].y, top + half)
    if (index > 0) y = Math.max(y, sorted[index - 1].y + height)
    if (avoid && y + half > avoid.top && y - half < avoid.bottom) {
      // Above the price tag when it's closer to its top, else below it.
      y = y < (avoid.top + avoid.bottom) / 2 && (index === 0 || avoid.top - half >= sorted[index - 1].y + height)
        ? avoid.top - half
        : avoid.bottom + half
    }
    sorted[index].y = y
  }
  for (let index = sorted.length - 1; index >= 0; index -= 1) {
    let y = Math.min(sorted[index].y, bottom - half)
    if (index < sorted.length - 1) y = Math.min(y, sorted[index + 1].y - height)
    sorted[index].y = y
  }
  return sorted
}

/** A value tag's height for the scales' text size: 16 px at CandL's 11. */
export function valueTagHeight(size: number): number {
  return Math.max(VALUE_TAG_HEIGHT, size + 5)
}

export function drawValueTag(ctx: CanvasRenderingContext2D, frame: SurfaceFrame, tag: ValueTag, height = VALUE_TAG_HEIGHT): void {
  const y = Math.round(tag.y)
  if (tag.outlined) {
    drawOutlinedTag(ctx, frame, y, height, tag.color, tag.text, scaleFont(frame.settings.scaleTextSize - 1))
    return
  }
  ctx.save()
  ctx.fillStyle = tag.color
  ctx.fillRect(frame.plotWidth + 1, y - height / 2, frame.width - frame.plotWidth - 1, height)
  ctx.fillStyle = '#fff'
  ctx.font = scaleFont(frame.settings.scaleTextSize - 1)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(tag.text, frame.plotWidth + 6, y)
  ctx.restore()
}
