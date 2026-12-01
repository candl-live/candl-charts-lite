import { describe, expect, it, vi } from 'vitest'
import { sanitizeChartSettings } from '../chart/themes'
import { sessionOf } from './chart-wiring'
import { applyStyles, defaultStyles, initialSettings, stylesOf } from './styles'
import { typedPeriod } from './ui/symbol-search/symbol-search'

// The session breaks as a style (styles.sessionBreaks), where they fall (a symbol's timezone and session), and the
// time frame typed in the symbol search.

describe('styles.sessionBreaks', () => {
  it('is on, dotted, 1 px and the theme\'s axis colour by default', () => {
    expect(stylesOf(initialSettings(), 'candles').sessionBreaks).toEqual({ show: true, color: null, size: 1, style: 'dotted' })
    expect(defaultStyles('dark').sessionBreaks.color).toBe('rgba(255, 255, 255, 0.16)')
    expect(defaultStyles('light').sessionBreaks.color).toBe('rgba(74, 84, 140, 0.3)')
  })

  it('sets each part, and reads back what it set', () => {
    const { settings, unsupported } = applyStyles(initialSettings(), 'candles', { sessionBreaks: { show: false, color: 'rgba(255, 0, 255, 0.5)', size: 3, style: 'solid' } })
    expect(unsupported).toEqual([])
    expect([settings.showSessionLines, settings.sessionLineColor, settings.sessionLineWidth, settings.sessionLineStyle]).toEqual([false, 'rgba(255, 0, 255, 0.5)', 3, 'solid'])
    expect(stylesOf(settings, 'candles').sessionBreaks).toEqual({ show: false, color: 'rgba(255, 0, 255, 0.5)', size: 3, style: 'solid' })
  })

  it('keeps the current value for a width out of 1 to 4 or a style it doesn\'t have, with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { settings } = applyStyles(initialSettings(), 'candles', { sessionBreaks: { size: 9, style: 'wavy' as never } })
    expect([settings.sessionLineWidth, settings.sessionLineStyle]).toEqual([1, 'dotted'])
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
    expect(sanitizeChartSettings({ sessionLineWidth: 2.4 }).sessionLineWidth).toBe(2)
  })
})

describe('where session breaks fall', () => {
  it('on the symbol\'s exchange zone and session start when it gives them', () => {
    expect(sessionOf({ ticker: 'A', timezone: 'Asia/Kolkata', session: '0915-1530' })).toEqual(['Asia/Kolkata', (9 * 60 + 15) * 60_000])
    expect(sessionOf({ ticker: 'A', timezone: 'America/New_York', session: '17:00-17:00' })).toEqual(['America/New_York', 17 * 3_600_000])
    expect(sessionOf({ ticker: 'A', timezone: 'Europe/London' })).toEqual(['Europe/London', 0])
  })

  it('on the chart\'s own zone (null) without one, with a zone the browser doesn\'t know, and reads a session only with a zone', () => {
    expect(sessionOf({ ticker: 'A' })).toEqual([null, 0])
    expect(sessionOf({ ticker: 'A', timezone: 'Mars/Olympus' })).toEqual([null, 0])
    expect(sessionOf({ ticker: 'A', session: '0915-1530' })).toEqual([null, 0])
    expect(sessionOf({ ticker: 'A', timezone: 'Asia/Tokyo', session: '2590-0100' })).toEqual(['Asia/Tokyo', 0])
  })
})

describe('a time frame typed in the symbol search', () => {
  it('reads as candl.live\'s: a number alone is minutes, m h d w, and M months', () => {
    expect(typedPeriod('15')).toEqual({ span: 15, type: 'minute' })
    expect(typedPeriod(' 4h ')).toEqual({ span: 4, type: 'hour' })
    expect(typedPeriod('1D')).toEqual({ span: 1, type: 'day' })
    expect(typedPeriod('2w')).toEqual({ span: 2, type: 'week' })
    expect(typedPeriod('1M')).toEqual({ span: 1, type: 'month' })
    expect(typedPeriod('3m')).toEqual({ span: 3, type: 'minute' })
  })

  it('is no time frame for words, zero or four digits', () => {
    for (const text of ['rel', 'btc', '0', '1000', '4hh', '', 'h4']) expect(typedPeriod(text)).toBeNull()
  })
})
