import { describe, expect, it } from 'vitest'
import { colorOr, isColor } from './color'

// the one colour check takes colours and nothing else.
const PAYLOAD_A = '#f00" data-pwn="1'
const PAYLOAD_B = '#f00"><img src=x onerror=window.__xss=1>'

describe('isColor', () => {
  it('takes every kind of colour a user can write', () => {
    for (const color of [
      '#f00', '#F00', '#f00c', '#ff0000', '#FF0000', '#ff000080',
      'rgb(255, 0, 0)', 'rgb( 255 , 0 , 0 )', 'rgba(255,0,0,0.5)', 'rgba(41, 98, 255, 0.12)', 'rgb(255 0 0 / 50%)',
      'hsl(0 100% 50%)', 'hsl(220 95% 52%)', 'hsla(275, 90%, 52%, 0.2)', 'hsl(210deg 50% 40%)', 'HSL(0, 100%, 50%)',
      'red', 'Red', 'gold', 'rebeccapurple', 'transparent',
    ]) expect(isColor(color), color).toBe(true)
  })

  it('refuses markup disguised as a colour', () => {
    expect(isColor(PAYLOAD_A)).toBe(false)
    expect(isColor(PAYLOAD_B)).toBe(false)
  })

  it('refuses anything that is not a colour', () => {
    for (const value of [
      '', ' red', 'red ', 'red;', 'red; background:url(x)', '#12345', '#1234567', '#ff00zz', '#',
      'rgb()', 'rgb(a,b,c)', 'rgb(1,2,3); x', 'rgb(1,2,3)"', 'rgb(1,2,3) red', 'url(x)', 'expression(alert(1))',
      'var(--x)', 'currentColor', 'inherit', 'initial', 'javascript', 'notacolour', '<b>', '"><img>', "'", '&amp;',
      'x'.repeat(65), `#${'f'.repeat(63)}`, 'red\n', 'rgb(1,2,3)\u0000',
    ]) expect(isColor(value), JSON.stringify(value)).toBe(false)
    for (const value of [null, undefined, 0, 255, {}, [], ['red'], true]) expect(isColor(value)).toBe(false)
  })

  it('a fallback for anything that is not a colour', () => {
    expect(colorOr('#abc', '#000')).toBe('#abc')
    expect(colorOr(PAYLOAD_B, '#000')).toBe('#000')
    expect(colorOr(undefined, null)).toBe(null)
  })
})
