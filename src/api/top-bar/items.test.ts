import { describe, expect, it, vi } from 'vitest'
import { usableLink } from '../logo-feature'
import { usableItems, usablePeriods } from './items'
import { periodLabel } from './periods'

describe('the top bar, as configured', () => {
  it('keeps the items in order, buttons of your own among the built-in ones', () => {
    const own = { icon: '<svg></svg>', title: 'Mine', onClick: () => undefined }
    expect(usableItems(['screenshot', own, 'periods', 'spacer', 'indicators', 'theme'])).toEqual(['screenshot', own, 'periods', 'spacer', 'indicators', 'theme'])
  })

  it('leaves out, with a warning, a name it does not know and a button of your own without onClick', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(usableItems(['theme', 'bogus', { icon: '<svg></svg>', title: 'x' }, null])).toEqual(['theme'])
    expect(warn).toHaveBeenCalledTimes(3)
    warn.mockRestore()
  })

  it('keeps the periods that are periods, with their labels', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(usablePeriods([{ span: 1, type: 'day' }, { span: 0, type: 'day' }, { span: 1, type: 'fortnight' }, { span: 3, type: 'minute', label: 'Three' }]))
      .toEqual([{ span: 1, type: 'day' }, { span: 3, type: 'minute', label: 'Three' }])
    expect(warn).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })

  it('names a period on its button: 1m, 15m, 4h, 1D, 1W, 1M, or its label', () => {
    expect([{ span: 1, type: 'minute' }, { span: 15, type: 'minute' }, { span: 4, type: 'hour' }, { span: 1, type: 'day' }, { span: 1, type: 'week' }, { span: 1, type: 'month' }]
      .map((period) => periodLabel(period as never))).toEqual(['1m', '15m', '4h', '1D', '1W', '1M'])
    expect(periodLabel({ span: 1, type: 'day', label: 'Daily' })).toBe('Daily')
  })
})

describe('the logo link', () => {
  it('takes http and https addresses and null; anything else is no link, with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(usableLink('https://candl.live')).toBe('https://candl.live')
    expect(usableLink('http://localhost:3000/x')).toBe('http://localhost:3000/x')
    expect(usableLink(null)).toBeNull()
    expect(usableLink('javascript:alert(1)')).toBeNull()
    expect(usableLink(42)).toBeNull()
    expect(warn).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })
})
