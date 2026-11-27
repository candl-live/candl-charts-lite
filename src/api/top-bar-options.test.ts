import { describe, expect, it } from 'vitest'
import { DEFAULT_LOGO, resolveLogo } from './logo'
import { defaultTopBar, resolveTopBar } from './top-bar-options'

describe('the topBar option', () => {
  it('is off by default, with the periods, indicators, theme and picture items and seven periods', () => {
    const bar = defaultTopBar()
    expect(bar.show).toBe(false)
    expect(bar.items).toEqual(['periods', 'indicators', 'spacer', 'theme', 'screenshot'])
    expect(bar.periods.map((period) => `${period.span}${period.type}`)).toEqual(['1minute', '5minute', '15minute', '1hour', '4hour', '1day', '1week'])
  })

  it('true and false show and hide it, keeping what it holds', () => {
    const shown = resolveTopBar(defaultTopBar(), true)
    expect(shown.show).toBe(true)
    expect(shown.items).toEqual(defaultTopBar().items)
    expect(resolveTopBar(shown, false).show).toBe(false)
  })

  it('an object shows it unless it says show: false, and replaces only the parts it names', () => {
    const own = { icon: '<svg></svg>', title: 'Mine', onClick: () => undefined }
    const next = resolveTopBar(defaultTopBar(), { items: ['theme', own] })
    expect(next.show).toBe(true)
    expect(next.items).toEqual(['theme', own])
    expect(next.periods).toEqual(defaultTopBar().periods)
    const periods = resolveTopBar(next, { show: false, periods: [{ span: 1, type: 'day' }] })
    expect(periods).toEqual({ show: false, items: ['theme', own], periods: [{ span: 1, type: 'day' }] })
  })

  it('leaves the settings it was given alone', () => {
    const given = { periods: [{ span: 2, type: 'hour' as const }] }
    const next = resolveTopBar(defaultTopBar(), given)
    next.periods[0].span = 9
    expect(given.periods[0].span).toBe(2)
  })

  it('undefined changes nothing', () => {
    const bar = defaultTopBar()
    expect(resolveTopBar(bar, undefined)).toBe(bar)
  })
})

describe('the logo option', () => {
  it('shows by default, linking to candl.live', () => {
    expect(resolveLogo({ ...DEFAULT_LOGO }, undefined)).toEqual({ show: true, link: 'https://candl.live' })
  })

  it('true/false, or { show, link }: what is left out stays', () => {
    expect(resolveLogo({ ...DEFAULT_LOGO }, false)).toEqual({ show: false, link: 'https://candl.live' })
    expect(resolveLogo({ show: false, link: 'https://candl.live' }, { link: 'https://example.com' })).toEqual({ show: true, link: 'https://example.com' })
    expect(resolveLogo({ ...DEFAULT_LOGO }, { link: null })).toEqual({ show: true, link: null })
    expect(resolveLogo({ ...DEFAULT_LOGO }, { show: false })).toEqual({ show: false, link: 'https://candl.live' })
  })
})
