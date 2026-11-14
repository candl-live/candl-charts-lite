import { describe, expect, it } from 'vitest'
import { spreadTags } from './indicator-layer'

// its "Labels on price scale": each plot's last value in a tag on its axis,
// moved apart so none covers another or the live price tag.

const tag = (y: number, text = String(y)) => ({ y, color: '#000', text })

describe('value tags on the price scale', () => {
  it('leave tags that don\'t touch where they are', () => {
    expect(spreadTags([tag(100), tag(50)], 0, 400, null).map((entry) => entry.y)).toEqual([50, 100])
  })

  it('move touching tags apart, a tag\'s height at least', () => {
    const ys = spreadTags([tag(100), tag(104), tag(108)], 0, 400, null).map((entry) => entry.y)
    expect(ys[1] - ys[0]).toBeGreaterThanOrEqual(16)
    expect(ys[2] - ys[1]).toBeGreaterThanOrEqual(16)
  })

  it('keep clear of the live price tag', () => {
    const [moved] = spreadTags([tag(205)], 0, 400, { top: 195, bottom: 228 })
    expect(moved.y - 8 >= 228 || moved.y + 8 <= 195).toBe(true)
  })

  it('stay inside their axis', () => {
    const ys = spreadTags([tag(395), tag(398), tag(399)], 0, 400, null).map((entry) => entry.y)
    expect(Math.max(...ys)).toBeLessThanOrEqual(392)
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(8)
  })
})
