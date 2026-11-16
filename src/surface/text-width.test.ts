import { beforeEach, describe, expect, it } from 'vitest'
import { forgetTextWidths, textWidth } from './text-width'

function canvas(font: string): { ctx: CanvasRenderingContext2D; measured: string[] } {
  const measured: string[] = []
  const ctx = { font, measureText: (text: string) => { measured.push(text); return { width: text.length * 7 } } }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, measured }
}

describe('text widths', () => {
  beforeEach(() => forgetTextWidths())

  it('are measured once for a text in a font', () => {
    const { ctx, measured } = canvas('12px sans-serif')
    expect(textWidth(ctx, 'O 101.25')).toBe(56)
    expect(textWidth(ctx, 'O 101.25')).toBe(56)
    expect(measured).toEqual(['O 101.25'])
  })

  it('are measured again in another font', () => {
    const { ctx, measured } = canvas('12px sans-serif')
    textWidth(ctx, 'Vol 3K')
    ctx.font = '14px sans-serif'
    textWidth(ctx, 'Vol 3K')
    expect(measured).toHaveLength(2)
  })

  it('start over when there are too many to keep, and keep nothing a canvas could not measure', () => {
    const { ctx, measured } = canvas('12px sans-serif')
    for (let i = 0; i < 2_500; i += 1) textWidth(ctx, `price ${i}`)
    textWidth(ctx, 'price 2499')
    expect(measured).toHaveLength(2_500)
    const blind = { font: 'x', measureText: () => ({ width: NaN }) } as unknown as CanvasRenderingContext2D
    expect(textWidth(blind, 'a')).toBe(0)
  })
})
