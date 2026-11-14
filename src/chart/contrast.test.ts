import { describe, expect, it } from 'vitest'
import { blend, contrastRatio, ensureContrast, parseColor, readableTextOn } from './contrast'

describe('contrast helpers', () => {
  it('reads hex and rgb colours', () => {
    expect(parseColor('#7C3AED')).toEqual([124, 58, 237])
    expect(parseColor('#fff')).toEqual([255, 255, 255])
    expect(parseColor('#08998180')).toEqual([8, 153, 129])
    expect(parseColor('rgba(16, 16, 18, 0.88)')).toEqual([16, 16, 18])
    expect(parseColor('not a colour')).toBeNull()
  })

  it('reads hsl() and alpha too, so no colour slips past the checks', () => {
    // The drawing tools' palette is hsl(); unread, ensureContrast passed it through unchanged.
    expect(parseColor('hsl(220 95% 52%)')).toEqual([16, 94, 249])
    expect(parseColor('hsl(52, 100%, 45%)')).toEqual([230, 199, 0])
    expect(parseColor('hsla(0 95% 52% / 0.5)')).toEqual([249, 16, 16])
    expect(parseColor('rgb(16 94 249 / 50%)')).toEqual([16, 94, 249])
    expect(parseColor('transparent')).toEqual([0, 0, 0])
    const yellow = ensureContrast('hsl(52 100% 45%)', '#ffffff')
    expect(yellow).not.toBe('hsl(52 100% 45%)')
    expect(contrastRatio(yellow, '#ffffff')).toBeGreaterThanOrEqual(4.5)
  })

  it('blends see-through colours by their own alpha', () => {
    // Auto Fib's labels sit on a clear tag: the text must be read against the chart.
    expect(blend('rgba(0,0,0,0)', '#ffffff', 1)).toBe('#ffffff')
    expect(blend('rgba(0, 0, 0, 0.5)', '#ffffff', 1)).toBe('#808080')
    expect(blend('#000000', '#ffffff', 0.5)).toBe('#808080')
  })

  it('returns colours that pass as written, after rounding to hex', () => {
    for (const color of ['#f91010', 'hsl(28 100% 50%)', 'hsl(140 85% 42%)', 'hsl(185 90% 45%)', '#F23645', '#089981']) {
      for (const against of ['#ffffff', '#ffecec', '#111111', '#16192C', '#5d606b']) {
        expect(contrastRatio(ensureContrast(color, against), against), `${color} on ${against}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('measures contrast like WCAG', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 1)
    expect(contrastRatio('#ffffff', '#7C3AED')).toBeCloseTo(5.7, 1)
    expect(contrastRatio('#2b2312', '#7C3AED')).toBeCloseTo(2.73, 1)
  })

  it('leaves colours that already read well alone', () => {
    expect(ensureContrast('#F23645', '#111111')).toBe('#F23645')
  })

  it('darkens on light backgrounds and lightens on dark ones, only as far as needed', () => {
    const onWhite = ensureContrast('#089981', '#ffffff')
    expect(contrastRatio(onWhite, '#ffffff')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(onWhite, '#ffffff')).toBeLessThan(6)
    const onDark = ensureContrast('#7C3AED', '#393248')
    expect(contrastRatio(onDark, '#393248')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(onDark, '#393248')).toBeLessThan(6)
  })

  it('makes a tag dark enough for white text', () => {
    for (const tag of ['#089981', '#F23645', '#f0b90b']) {
      expect(contrastRatio('#ffffff', ensureContrast(tag, '#ffffff'))).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('blends a see-through fill over its backdrop', () => {
    expect(blend('#000000', '#ffffff', 0.5)).toBe('#808080')
    expect(blend('#101012', '#ffffff', 0.81)).toBe('#3d3d3f')
  })

  it('picks white or near-black text for a background', () => {
    expect(readableTextOn('#7C3AED')).toBe('#ffffff')
    expect(readableTextOn('#f0b90b')).toBe('#0f0f0f')
  })
})
