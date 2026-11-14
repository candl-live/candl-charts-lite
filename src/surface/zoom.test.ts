import { describe, expect, it } from 'vitest'
import { MAX_VISIBLE_BARS, MIN_VISIBLE_BARS, clampRange, edgeView, maxVisibleBars, pointAnchoredView, rightAnchoredView, wheelPixels, wheelZoomFactor } from './zoom'

describe('zoom limits', () => {
  it('caps the bars in view by chart width and by an absolute maximum', () => {
    expect(maxVisibleBars(300)).toBe(600)
    expect(maxVisibleBars(1376)).toBe(MAX_VISIBLE_BARS)
    expect(maxVisibleBars(0)).toBe(MAX_VISIBLE_BARS)
  })

  it('keeps a range between the minimum, the bar count and the width cap', () => {
    expect(clampRange(2, 50_000, 1376)).toBe(MIN_VISIBLE_BARS)
    expect(clampRange(150_000, 200_000, 1376)).toBe(MAX_VISIBLE_BARS)
    expect(clampRange(5000, 300, 1376)).toBe(360)
    expect(clampRange(400, 50_000, 1376)).toBe(400)
  })
})

describe('wheel zoom', () => {
  const wheel = (deltaY: number, deltaMode = 0, ctrlKey = false) => wheelZoomFactor({ deltaY, deltaMode, ctrlKey }, 800)

  it('zooms in proportion to the delta, so trackpad steps are small', () => {
    expect(wheel(2)).toBeCloseTo(1.0017, 4)
    expect(wheel(100)).toBeCloseTo(1.0887, 3)
    expect(wheel(-100)).toBeCloseTo(1 / 1.0887, 3)
  })

  it('caps one event, whatever its unit or source', () => {
    expect(wheel(5000)).toBe(wheel(100))
    expect(wheel(3, 1)).toBeCloseTo(wheel(48), 10)
    expect(wheel(1, 2)).toBe(wheel(100))
    expect(wheel(100, 0, true)).toBe(wheel(100))
    expect(wheelPixels(-9999, 0, 800)).toBe(-100)
  })
})

describe('zoom anchor', () => {
  it('keeps the right edge where it was, zooming in or out', () => {
    expect(rightAnchoredView(3067.5, 171)).toEqual({ start: 2896.5, end: 3067.5 })
    expect(rightAnchoredView(3067.5, 600)).toEqual({ start: 2467.5, end: 3067.5 })
  })
})

describe('the chart keys’ and Cmd+wheel’s views', () => {
  it('Cmd+wheel keeps the bar under the pointer where it is', () => {
    // 100 bars from bar 400; the pointer a quarter of the way across is on bar 425.
    const view = pointAnchoredView(425, 0.25, 80)
    expect(view).toEqual({ start: 405, end: 485 })
    expect(view.start + 0.25 * (view.end - view.start)).toBe(425)
    // A pointer past either edge counts as that edge.
    expect(pointAnchoredView(425, 1.5, 80)).toEqual({ start: 345, end: 425 })
  })

  it('Alt+Shift+← starts at the first bar; Alt+Shift+→ ends on the latest, with the right margin', () => {
    expect(edgeView('first', 1500, 120, 4)).toEqual({ start: 0, end: 120 })
    expect(edgeView('last', 1500, 120, 4)).toEqual({ start: 1384, end: 1504 })
  })
})
