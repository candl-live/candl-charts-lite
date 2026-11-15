import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_CROSSHAIR, DEFAULT_LEGEND, mergeParts } from './options'

describe('legend and crosshair options', () => {
  it('everything is on by default', () => {
    expect(Object.values(DEFAULT_LEGEND).every(Boolean)).toBe(true)
    expect(Object.values(DEFAULT_CROSSHAIR).every(Boolean)).toBe(true)
  })

  it('true or false is show; an object switches parts, leaving the rest', () => {
    expect(mergeParts({ ...DEFAULT_LEGEND }, false, DEFAULT_LEGEND, 'legend')).toEqual({ ...DEFAULT_LEGEND, show: false })
    const next = mergeParts({ ...DEFAULT_LEGEND }, { volume: false, exchange: false }, DEFAULT_LEGEND, 'legend')
    expect(next).toEqual({ ...DEFAULT_LEGEND, volume: false, exchange: false })
    expect(mergeParts(next, { volume: true }, DEFAULT_LEGEND, 'legend')).toEqual({ ...DEFAULT_LEGEND, exchange: false })
  })

  it('names a part it does not have and a value that is not true or false, and keeps the rest', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const next = mergeParts({ ...DEFAULT_CROSSHAIR }, { bogus: true, timeLabel: 'no', priceLabel: false } as never, DEFAULT_CROSSHAIR, 'crosshair')
    expect(next).toEqual({ ...DEFAULT_CROSSHAIR, priceLabel: false })
    expect(warn).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })
})
