import { describe, expect, it } from 'vitest'
import { PALETTE } from '../../drawings/palette'
import { toHexColour } from './hex'

// The colour pickers' hex field: a swatch's value written as #rrggbb.

describe('colours as hex', () => {
  it('turns a swatch value into #rrggbb, for chart settings', () => {
    expect(toHexColour('hsl(0 100% 50%)')).toBe('#ff0000')
    expect(toHexColour('hsl(220 100% 50%)')).toBe('#0055ff')
    expect(toHexColour('#ABCDEF')).toBe('#abcdef')
    expect(toHexColour('rgb(0, 128, 0)')).toBe('#008000')
    for (const entry of PALETTE) expect(toHexColour(entry)).toMatch(/^#[0-9a-f]{6}$/)
    expect(toHexColour('nonsense')).toBeNull()
  })
})
