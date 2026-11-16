import { describe, expect, it, vi } from 'vitest'
import { mergedParams, recoloured } from './indicator-update'
import type { ResolvedIndicator } from './indicators'
import type { IndicatorInstance } from '../indicators/runtime'
import type { StyledParts } from '../indicators/style'

const definition: ResolvedIndicator = { id: 'x', placement: 'pane', params: [{ key: 'length', default: 14 }, { key: 'smooth', default: 0 }] }
const instance: IndicatorInstance = { uid: 'x-1', id: 'x', params: { length: 14, smooth: 0 } }
const parts = { outputs: [{ name: 'K' }, { name: 'D' }], levels: [], levelFills: [] } as unknown as StyledParts

describe('changing an indicator on a chart', () => {
  it('takes the inputs it has, true/false as 1/0, and names one it does not have', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(mergedParams(instance.params, { length: 50, smooth: true, bogus: 3, }, definition, 'X')).toEqual({ length: 50, smooth: 1 })
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('X has no input "bogus"; its inputs are: length, smooth'))
    expect(mergedParams(instance.params, { length: Number.NaN }, definition, 'X')).toEqual({ length: 14, smooth: 0 })
    expect(mergedParams(instance.params, undefined, definition, 'X')).toEqual(instance.params)
    warn.mockRestore()
  })

  it('colours by line name need no drawn lines', () => {
    expect(recoloured(instance, { D: '#ff0000' }, null)?.styles).toEqual({ 'plot:D': { color: '#ff0000' } })
  })

  it('colours in line order wait for the lines, then go to each in turn', () => {
    expect(recoloured(instance, ['#111111', '#222222'], null)).toBeNull()
    expect(recoloured(instance, ['#111111', '#222222', '#333333'], parts)?.styles).toEqual({ 'plot:K': { color: '#111111' }, 'plot:D': { color: '#222222' } })
  })

  it('keeps the rest of a line\'s style, and leaves out what is not a colour', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const styled = { ...instance, styles: { 'plot:K': { lineWidth: 2 } } }
    expect(recoloured(styled, { K: 'red', D: 'url(x)' }, null)?.styles).toEqual({ 'plot:K': { lineWidth: 2, color: 'red' } })
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })
})
