import { describe, expect, it } from 'vitest'
import { formatPaneValue } from '../chart/scales'
import { plotName as plotTitle } from './style'

describe('indicator readings', () => {
  it('keep pane values readable at any size', () => {
    expect(formatPaneValue(56.789)).toBe('56.79')
    expect(formatPaneValue(-114.234)).toBe('-114.23')
    expect(formatPaneValue(12_345.6)).toBe('12,345.60')
    expect(formatPaneValue(1_234_567)).toBe('1.23M')
    // MACD on a coin at 0.0000124 used to read 0.0000.
    expect(formatPaneValue(0.000000123)).toBe('0.0000001230')
    expect(formatPaneValue(0.0123)).toBe('0.01230')
  })

  it('names plots the way traders write them', () => {
    expect(plotTitle('rsi-based ma')).toBe('RSI-based MA')
    expect(plotTitle('span a')).toBe('Span A')
    expect(plotTitle('upper bollinger band')).toBe('Upper Bollinger band')
    expect(plotTitle('signal_line')).toBe('Signal line')
    expect(plotTitle('basis')).toBe('Basis')
  })
})

describe('indicator inputs', () => {
  it('apply as whole numbers within range', async () => {
    const { clampParams, parseParamValue } = await import('./runtime')
    const length = { key: 'period', label: 'Length', default: 14, min: 1, max: 5000, step: 1 }
    expect(parseParamValue(length, '0')).toBe(1)
    expect(parseParamValue(length, '2.5')).toBe(3)
    expect(parseParamValue(length, '100000')).toBe(5000)
    expect(parseParamValue(length, '')).toBeNull()
    expect(parseParamValue(length, '-')).toBeNull()
    const definition = { id: 'rsi', label: 'RSI', shortLabel: 'RSI', placement: 'pane', params: [length] } as unknown as Parameters<typeof clampParams>[0]
    expect(clampParams(definition, { period: -5, other: 7 })).toEqual({ period: 1, other: 7 })
  })
})
