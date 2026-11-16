import { describe, expect, it } from 'vitest'
import { TimeScale } from '../../chart/scales'
import { DEFAULT_CHART_SETTINGS } from '../../chart/themes'
import type { ChartSurface } from './index'
import { clampView, setTimes } from './viewport'

// The bar-index window when every bar is replaced: a new market or timeframe
// clears the bars, then loads its own.

const MINUTE = 60_000
const times = (count: number, from = 0): number[] => Array.from({ length: count }, (_, i) => from + i * MINUTE)

/** As much of a surface as the time window needs. */
function surfaceOf(width: number): ChartSurface {
  const surface = {
    ts: new TimeScale(),
    timesArr: [] as number[],
    viewInitialised: false,
    restingFitPending: false,
    width,
    chartSettings: DEFAULT_CHART_SETTINGS,
    restingBarCount: () => 150,
    clampView: () => clampView(surface as unknown as ChartSurface),
    invalidateGeometry: () => undefined,
  }
  surface.ts.plotWidth = width
  return surface as unknown as ChartSurface
}

describe('the window after every bar is replaced', () => {
  it('goes to the latest bars of a shorter series, as wide as it was', () => {
    const surface = surfaceOf(1200)
    setTimes(surface, times(5000))
    // Scrolled back and zoomed: 300 bars, well inside the 5,000.
    surface.ts.view = { start: 4000, end: 4300 }
    setTimes(surface, [])
    setTimes(surface, times(500, 9e9))
    const { start, end } = surface.ts.view
    expect(end - start).toBe(300)
    expect(end).toBe(500 + DEFAULT_CHART_SETTINGS.marginRight)
    // Not the last four bars of it, which is where the old window clamped to.
    expect(start).toBeLessThan(500 - 100)
  })

  it('does the same from the live edge of a longer series', () => {
    const surface = surfaceOf(1200)
    setTimes(surface, times(1000))
    const before = surface.ts.view.end - surface.ts.view.start
    setTimes(surface, [])
    setTimes(surface, times(300, 9e9))
    expect(surface.ts.view.end - surface.ts.view.start).toBe(before)
    expect(surface.ts.view.end).toBe(300 + DEFAULT_CHART_SETTINGS.marginRight)
  })

  it('still stays where it is when bars are added ahead, and follows the live edge', () => {
    const surface = surfaceOf(1200)
    const first = times(1000, 500 * MINUTE)
    setTimes(surface, first)
    surface.ts.view = { start: 100, end: 400 }
    setTimes(surface, [...times(500), ...first])
    expect(surface.ts.view).toEqual({ start: 600, end: 900 })
    surface.ts.view = { start: 1300, end: 1505 }
    setTimes(surface, [...times(500), ...first, 1500 * MINUTE])
    expect(surface.ts.view).toEqual({ start: 1301, end: 1506 })
  })
})
