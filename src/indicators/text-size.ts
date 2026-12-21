import { FONT_FAMILY } from '../chart/themes'
import type { TextSize } from './types'

/** Pixel sizes of a script's text sizes; 'normal' is the size shapes always had (SMALL_FONT). */
export const TEXT_PX: Record<TextSize, number> = { tiny: 8, small: 9, normal: 10, large: 13, huge: 17 }

/** The font for a text size. */
export function textFont(size: TextSize | undefined): string {
  return `${TEXT_PX[size ?? 'normal']}px ${FONT_FAMILY}`
}
