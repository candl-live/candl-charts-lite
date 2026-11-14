import { describe, expect, it } from 'vitest'
import { getIndicator } from './index'
import { indicatorLabel } from './runtime'
import { declareScript } from './scripting/engine'
import { validateDeclaration } from './scripting/validate'

// An indicator's legend label is its short name and settings, without the
// price source it reads: "SMA 20", not "SMA 20 Close". The settings still
// offer the source.

describe('indicator legend labels', () => {
  it('leave the price source out, whichever it is', () => {
    const sma = getIndicator('sma')!
    expect(indicatorLabel(sma, { period: 20, source: 0 })).toBe('SMA 20')
    // High, HL2: still just the settings that are numbers.
    expect(indicatorLabel(sma, { period: 50, source: 2 })).toBe('SMA 50')
    expect(indicatorLabel(sma, { period: 50, source: 4 })).toBe('SMA 50')
    expect(indicatorLabel(getIndicator('rsi')!, { period: 14, source: 0 })).toBe('RSI 14')
  })

  it('keep other choices, such as a moving-average type', () => {
    const { params } = declareScript("input.int('length', 'Length', 9); input.ma('kind', 'Type', 'EMA'); input.source('src', 'Source'); plot(close)")
    const definition = { ...getIndicator('sma')!, shortLabel: 'X', params }
    expect(indicatorLabel(definition, {})).toBe('X 9 EMA')
  })

  it('know a source input after a worker hands its declaration back', () => {
    const declared = declareScript("input.source('src', 'Source', 'high'); plot(close)")
    expect(declared.params[0].source).toBe(true)
    const { params } = validateDeclaration(JSON.parse(JSON.stringify(declared)))
    expect(params[0]).toMatchObject({ key: 'src', source: true })
    expect(params[0].options?.map((option) => option.label)).toContain('High')
  })
})
