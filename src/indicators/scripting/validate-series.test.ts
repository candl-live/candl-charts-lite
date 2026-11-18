import { describe, expect, it } from 'vitest'
import { colorSeries, isPackedColors, packedColorSeries } from './validate-series'

describe('bar colours sent packed by the worker', () => {
  it('come back bar by bar, each colour checked once and shared by its bars', () => {
    const packed = { palette: ['#26a69a', 'not a colour', '#ef5350'], index: new Uint16Array([1, 0, 3, 1, 2, 3]) }
    expect(isPackedColors(packed)).toBe(true)
    const colors = packedColorSeries(packed, 8)
    expect(colors).toEqual(['#26a69a', null, '#ef5350', '#26a69a', null, '#ef5350', null, null])
  })

  it('read as the same colours as the bar-by-bar series they stand for', () => {
    const plain = Array.from({ length: 1000 }, (_, i) => (i % 3 === 0 ? '#2962ff' : i % 3 === 1 ? null : 'rgba(0, 0, 0, 0.5)'))
    const palette = ['#2962ff', 'rgba(0, 0, 0, 0.5)']
    const index = new Uint16Array(plain.map((color) => (color === null ? 0 : palette.indexOf(color) + 1)))
    expect(packedColorSeries({ palette, index }, 1000)).toEqual(colorSeries(plain, 1000))
  })

  it('a place past the palette is no colour, and anything else is not packed', () => {
    expect(packedColorSeries({ palette: ['#fff'], index: new Uint16Array([2]) }, 1)).toEqual([null])
    expect(isPackedColors({ palette: [], index: [1, 2] })).toBe(false)
    expect(isPackedColors(['#fff'])).toBe(false)
  })
})
