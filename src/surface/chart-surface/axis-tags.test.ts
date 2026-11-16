import { describe, expect, it } from 'vitest'
import { PriceScale } from '../../chart/scales'
import { DEFAULT_TIME_STYLE } from '../../chart/scales'
import type { ChartColors } from '../../chart/themes'
import type { ChartSurface } from './index'
import { axisTagsMoved, drawAxisLabels } from './axes'

// The price axis's labels are drawn before the layers, so they give way to the tags as the paint before left
// them. A tag that moved in this paint must bring one more, or a label stays hidden where no tag is any more.

/** A surface with one layer whose tag sits at `band.top`, and the prices its axis wrote in the last paint. */
function surfaceWith(band: { top: number; bottom: number } | null): { surface: ChartSurface; written: string[]; move: (next: { top: number; bottom: number } | null) => void } {
  const written: string[] = []
  let at = band
  const ctx = { fillText: (text: string) => { written.push(text) } }
  const surface = {
    ctx,
    chartSettings: { scaleTextSize: 12 },
    layers: [{ layer: { axisTagBand: () => at } }],
    priceMode: 'linear',
    precision: 2,
    timeMark: null,
    ts: { count: 0, intervalMs: 60_000 },
  }
  return { surface: surface as unknown as ChartSurface, written, move: (next) => { at = next } }
}

function paintLabels(surface: ChartSurface, written: string[]): string[] {
  written.length = 0
  const scale = new PriceScale(0, 400, 100, 140)
  drawAxisLabels(surface, {} as ChartColors, 1000, 0, 400, 400, [110, 120, 130], [], scale, null, DEFAULT_TIME_STYLE)
  return [...written]
}

describe('price tags and the axis labels beside them', () => {
  it('ask for one more paint when a tag moved, and the label it hid comes back in it', () => {
    const scale = new PriceScale(0, 400, 100, 140)
    const y120 = scale.priceToY(120)
    const { surface, written, move } = surfaceWith({ top: y120 - 9, bottom: y120 + 9 })
    expect(paintLabels(surface, written)).toEqual(['110.00', '130.00'])
    expect(axisTagsMoved(surface)).toBe(false)
    // The layers draw: the tag goes up to 135, clear of every label.
    const y135 = scale.priceToY(135)
    move({ top: y135 - 9, bottom: y135 + 9 })
    expect(axisTagsMoved(surface)).toBe(true)
    expect(paintLabels(surface, written)).toEqual(['110.00', '120.00', '130.00'])
    expect(axisTagsMoved(surface)).toBe(false)
  })

  it('keep asking while the tags keep moving (a drag), and stop for tags that only swap between two places', () => {
    const { surface, written, move } = surfaceWith({ top: 10, bottom: 28 })
    const asked: boolean[] = []
    for (let paint = 0; paint < 6; paint++) {
      paintLabels(surface, written)
      move({ top: 10 + (paint + 1) * 30, bottom: 28 + (paint + 1) * 30 })
      asked.push(axisTagsMoved(surface))
    }
    expect(asked).toEqual([true, true, true, true, true, true])
    const swapping: boolean[] = []
    for (let paint = 0; paint < 6; paint++) {
      paintLabels(surface, written)
      move(paint % 2 === 0 ? { top: 300, bottom: 318 } : { top: 340, bottom: 358 })
      swapping.push(axisTagsMoved(surface))
    }
    expect(swapping.slice(2)).toEqual([false, false, false, false])
  })
})
