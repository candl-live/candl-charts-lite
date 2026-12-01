import { describe, expect, it } from 'vitest'
import { carried, DEFAULT_SYNC, ghostOf, syncFrom, turnedOn, viewRule } from './sync'

describe('the sync rules', () => {
  it('start all off, as on candl.live', () => {
    expect(DEFAULT_SYNC).toEqual({ symbol: false, interval: false, crosshair: false, time: false, dateRange: false })
  })

  it('read settings from anything, keeping what is not a boolean as it was', () => {
    expect(syncFrom({ symbol: true, time: 'yes', other: true })).toEqual({ ...DEFAULT_SYNC, symbol: true })
    expect(syncFrom(null)).toEqual(DEFAULT_SYNC)
    expect(syncFrom([true])).toEqual(DEFAULT_SYNC)
    expect(syncFrom({ crosshair: true }, { ...DEFAULT_SYNC, symbol: true })).toEqual({ ...DEFAULT_SYNC, symbol: true, crosshair: true })
  })

  it('know which switches were just turned on', () => {
    expect(turnedOn(DEFAULT_SYNC, { ...DEFAULT_SYNC, symbol: true, time: true })).toEqual(['symbol', 'time'])
    expect(turnedOn({ ...DEFAULT_SYNC, symbol: true }, { ...DEFAULT_SYNC, symbol: true })).toEqual([])
    expect(turnedOn({ ...DEFAULT_SYNC, symbol: true }, DEFAULT_SYNC)).toEqual([])
  })

  it('carry a symbol and an interval only where their switch is on', () => {
    const both = { symbol: true, period: true }
    expect(carried(DEFAULT_SYNC, both)).toEqual({ symbol: false, period: false })
    expect(carried({ ...DEFAULT_SYNC, symbol: true }, both)).toEqual({ symbol: true, period: false })
    expect(carried({ ...DEFAULT_SYNC, interval: true }, both)).toEqual({ symbol: false, period: true })
    expect(carried({ ...DEFAULT_SYNC, symbol: true, interval: true }, { symbol: false, period: true })).toEqual({ symbol: false, period: true })
  })

  it('date range wins over time; neither moves nothing', () => {
    expect(viewRule(DEFAULT_SYNC)).toBeNull()
    expect(viewRule({ ...DEFAULT_SYNC, time: true })).toBe('time')
    expect(viewRule({ ...DEFAULT_SYNC, dateRange: true })).toBe('range')
    expect(viewRule({ ...DEFAULT_SYNC, time: true, dateRange: true })).toBe('range')
  })

  it('show another chart\'s crosshair at its time everywhere, at its price only on the same market', () => {
    const point = { time: 1000, price: 12.5 }
    expect(ghostOf(point, { ticker: 'AAA', period: '1minute' }, { ticker: 'AAA', period: '1hour' })).toEqual({ time: 1000, price: 12.5 })
    expect(ghostOf(point, { ticker: 'AAA', period: '1minute' }, { ticker: 'BBB', period: '1minute' })).toEqual({ time: 1000, price: null })
    expect(ghostOf(point, { ticker: null, period: null }, { ticker: null, period: null })).toEqual({ time: 1000, price: null })
    expect(ghostOf(null, { ticker: 'AAA', period: null }, { ticker: 'AAA', period: null })).toBeNull()
    expect(ghostOf({ time: Number.NaN, price: 1 }, { ticker: 'AAA', period: null }, { ticker: 'AAA', period: null })).toBeNull()
  })
})
