import { describe, expect, it } from 'vitest'
import { formatCompact, formatPaneValue, formatPrice, inferPricePrecision, paneAxisFormatter } from './scales'

describe('alert and list prices', () => {
  it('keep a cheap coin’s digits and a big price’s separators', () => {
    expect(formatPrice(0.00001214, inferPricePrecision(0.00001214))).toBe('0.00001214')
    expect(formatPrice(98_148.67, inferPricePrecision(98_148.67))).toBe('98,148.67')
    expect(formatPrice(1.2345, inferPricePrecision(1.2345))).toBe('1.2345')
  })
})

describe('chart settings colours', () => {
  it('Axis text recolours the axes (drawn in mutedText)', async () => {
    const { resolvedColors, DEFAULT_CHART_SETTINGS } = await import('./themes')
    const colors = resolvedColors('dark', { ...DEFAULT_CHART_SETTINGS, textColor: '#ff00ff' })
    expect(colors.mutedText).toBe('#ff00ff')
    expect(colors.text).toBe('#ff00ff')
  })
})

describe('the percent axis', () => {
  it('labels a price as a change from the base, with a true minus', async () => {
    const { formatPercentChange } = await import('./scales')
    expect(formatPercentChange(101.5, 100)).toBe('+1.50%')
    expect(formatPercentChange(99.75, 100)).toBe('−0.25%')
    expect(formatPercentChange(100.001, 100)).toBe('0.00%')
  })

  it('puts its ticks at round percent steps from the base', async () => {
    const { PriceScale, percentTicks } = await import('./scales')
    const scale = new PriceScale(0, 400, 96_000, 99_000)
    const base = 97_123.45
    const percents = percentTicks(scale, base).map((price) => (price / base - 1) * 100)
    expect(percents.length).toBeGreaterThan(3)
    const step = percents[1] - percents[0]
    for (let index = 1; index < percents.length; index += 1) expect(percents[index] - percents[index - 1]).toBeCloseTo(step, 9)
    // Round steps (0.1, 0.2, 0.25, 0.5, 1…), each a whole multiple of the step.
    expect([0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5]).toContainEqual(Number(step.toFixed(6)))
    for (const percent of percents) expect(Math.abs(percent / step - Math.round(percent / step))).toBeLessThan(1e-6)
  })
})

// a pane scale's ticks below zero start at -0 × step, which read "-0.00".
describe('zero', () => {
  it('never has a minus sign', () => {
    expect(formatPrice(-0, 2)).toBe('0.00')
    expect(formatPaneValue(-0)).toBe('0.00')
    expect(formatPrice(-0.001, 2)).toBe('0.00')
    expect(formatPrice(-0.4, 0)).toBe('0')
  })

  it('negative values keep theirs', () => {
    expect(formatPrice(-1.5, 2)).toBe('-1.50')
    expect(formatPrice(-0.006, 2)).toBe('-0.01')
    expect(formatPrice(-1234.5, 2)).toBe('-1,234.50')
    expect(formatPaneValue(-0.0004)).toBe('-0.0004000')
  })
})

describe('indicator pane axes', () => {
  const labels = (ticks: number[]) => ticks.map(paneAxisFormatter(ticks))
  it('label every tick with the same decimals', () => {
    expect(labels([0, 0.5, 1])).toEqual(['0.00', '0.50', '1.00'])
    expect(labels([-40, -20, 0, 20])).toEqual(['-40.00', '-20.00', '0.00', '20.00'])
  })
  it('take more decimals only where the step needs them', () => {
    expect(labels([0.00002, 0.00004, 0.00006])).toEqual(['0.00002', '0.00004', '0.00006'])
    expect(labels([-0.0005, 0, 0.0005])).toEqual(['-0.0005', '0.0000', '0.0005'])
  })
  it('keep big values compact, and a lone tick as any reading', () => {
    expect(labels([0, 500000, 1000000])).toEqual(['0.00', '500.00K', '1.00M'])
    expect(labels([0.5])).toEqual([formatPaneValue(0.5)])
  })
})

describe('volume readings', () => {
  it('read no volume as 0 and drop trailing zeros below 1', () => {
    expect(formatCompact(0)).toBe('0')
    expect(formatCompact(-0)).toBe('0')
    expect(formatCompact(0.5)).toBe('0.5')
    expect(formatCompact(0.1234)).toBe('0.1234')
    expect(formatCompact(0.00004)).toBe('0')
  })

  it('keep larger volumes as before', () => {
    expect([1.5, 42, 250, 1_234, 5_600_000].map(formatCompact)).toEqual(['1.50', '42.00', '250', '1.23K', '5.60M'])
  })
})
