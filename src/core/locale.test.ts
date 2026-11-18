import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatDate, formatFullTime, formatPrice, formatTimeTickLabel } from '../chart/scales'
import { DEFAULT_WORDS, getLocale, onLocaleChange, setLocale, words } from './locale'

afterEach(() => setLocale({}))

describe('the page language', () => {
  it('is English by default: 1,234.50, Jan, Mon', () => {
    expect(formatPrice(1234.5, 2)).toBe('1,234.50')
    expect(formatDate(new Date(Date.UTC(2026, 0, 5)), "dd MMM 'yy")).toBe("05 Jan '26")
    expect(getLocale().locale).toBe('en-US')
  })

  it('writes numbers, months and days in the language set', () => {
    setLocale({ locale: 'de-DE' })
    expect(formatPrice(1234.5, 2)).toBe('1.234,50')
    expect(formatPrice(-0.001, 2)).toBe('0,00')
    const german = (options: Intl.DateTimeFormatOptions, time: number): string => new Intl.DateTimeFormat('de-DE', { ...options, timeZone: 'UTC' }).format(time)
    expect(formatTimeTickLabel(Date.UTC(2026, 2, 1), Date.UTC(2026, 1, 28), 86_400_000)).toBe(german({ month: 'short' }, Date.UTC(2026, 2, 15)))
    const monday = Date.UTC(2026, 0, 5)
    expect(formatFullTime(monday, 86_400_000)).toBe(`${german({ weekday: 'short' }, monday)} 05 ${german({ month: 'short' }, Date.UTC(2026, 0, 15))} '26`)
  })

  it("takes the chart's words, any of them, and keeps the rest", () => {
    setLocale({ locale: 'de-DE', words: { volume: 'Volumen', legendVolume: 'Vol.' } })
    expect(words().volume).toBe('Volumen')
    expect(words().legendVolume).toBe('Vol.')
    expect(words().open).toBe(DEFAULT_WORDS.open)
    setLocale({})
    expect(words().volume).toBe('Volume')
  })

  it('names what it cannot use, and keeps English for it', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    setLocale({ locale: 'not a language!', words: { nonsense: 'x', open: 3 } as never })
    expect(getLocale().locale).toBe('en-US')
    expect(words().open).toBe('Open')
    expect(warn).toHaveBeenCalledTimes(3)
    expect(() => setLocale(null as never)).toThrow(TypeError)
    warn.mockRestore()
  })

  it('tells the charts on the page, until they stop listening', () => {
    const heard = vi.fn()
    const off = onLocaleChange(heard)
    setLocale({ locale: 'fr-FR' })
    off()
    setLocale({})
    expect(heard).toHaveBeenCalledTimes(1)
  })
})
