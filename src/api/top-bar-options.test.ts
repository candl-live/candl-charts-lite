import { describe, expect, it } from 'vitest'
import { DEFAULT_LOGO, resolveLogo } from './logo'
import { defaultTopBar, resolveBottomBar, resolveRightBar, resolveTopBar, type BottomBarSettings, type RightBarSettings } from './top-bar-options'

describe('the topBar option', () => {
  it('is off by default: the market, the key button, time frames, chart type and indicators, then a picture and full screen; ten periods; the custom row on', () => {
    const bar = defaultTopBar()
    expect(bar.show).toBe(false)
    expect(bar.items).toEqual(['symbol', 'apiProviderKey', 'periods', 'chartType', 'indicators', 'spacer', 'screenshot', 'fullscreen'])
    expect(bar.periods.map((period) => `${period.span}${period.type}`)).toEqual(['1minute', '3minute', '5minute', '15minute', '30minute', '1hour', '4hour', '1day', '1week', '1month'])
    expect(bar.customPeriod).toBe(true)
    expect(bar.onSymbolClick).toBeNull()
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
    expect(periods).toEqual({ show: false, items: ['theme', own], periods: [{ span: 1, type: 'day' }], customPeriod: true, onSymbolClick: null })
  })

  it('customPeriod and onSymbolClick are kept until changed; anything but a function is no click', () => {
    const click = (): void => undefined
    const set = resolveTopBar(defaultTopBar(), { customPeriod: false, onSymbolClick: click })
    expect(set).toMatchObject({ show: true, customPeriod: false, onSymbolClick: click })
    const again = resolveTopBar(set, { periods: [{ span: 1, type: 'day' }] })
    expect(again).toMatchObject({ customPeriod: false, onSymbolClick: click, periods: [{ span: 1, type: 'day' }] })
    expect(resolveTopBar(again, { customPeriod: 'no' as never, onSymbolClick: 'x' as never })).toMatchObject({ customPeriod: false, onSymbolClick: null })
    expect(resolveTopBar(again, { onSymbolClick: null, customPeriod: true })).toMatchObject({ customPeriod: true, onSymbolClick: null })
    expect(resolveTopBar(again, false)).toMatchObject({ show: false, customPeriod: false, onSymbolClick: click })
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
    expect(resolveLogo({ ...DEFAULT_LOGO }, undefined)).toEqual({ show: true, link: 'https://candl.live/' })
  })

  it('true/false, or { show, link }: what is left out stays', () => {
    expect(resolveLogo({ ...DEFAULT_LOGO }, false)).toEqual({ show: false, link: 'https://candl.live/' })
    expect(resolveLogo({ show: false, link: 'https://candl.live/' }, { link: 'https://example.com' })).toEqual({ show: true, link: 'https://example.com' })
    expect(resolveLogo({ ...DEFAULT_LOGO }, { link: null })).toEqual({ show: true, link: null })
    expect(resolveLogo({ ...DEFAULT_LOGO }, { show: false })).toEqual({ show: false, link: 'https://candl.live/' })
  })
})

describe('the bottomBar option', () => {
  const off: BottomBarSettings = { show: false, ranges: {}, goTo: true, clock: true }

  it('true and false show and hide it; undefined changes nothing', () => {
    expect(resolveBottomBar(off, true)).toEqual({ ...off, show: true })
    expect(resolveBottomBar({ ...off, show: true }, false).show).toBe(false)
    expect(resolveBottomBar(off, undefined)).toBe(off)
  })

  it('an object shows it unless it says show: false, keeps what it does not name, and adds its ranges to those given before', () => {
    const one = resolveBottomBar(off, { ranges: { '1D': { span: 5, type: 'minute' } }, clock: false })
    expect(one).toEqual({ show: true, ranges: { '1D': { span: 5, type: 'minute' } }, goTo: true, clock: false })
    const two = resolveBottomBar(one, { ranges: { '5Y': null }, show: false })
    expect(two).toEqual({ show: false, ranges: { '1D': { span: 5, type: 'minute' }, '5Y': null }, goTo: true, clock: false })
  })
})

describe('the rightBar option', () => {
  const off: RightBarSettings = { show: false, items: ['layers'], open: null }

  it('true shows the bar with Layers, closed; an object can open its panel', () => {
    expect(resolveRightBar(off, true)).toEqual({ show: true, items: ['layers'], open: null })
    expect(resolveRightBar(off, { open: 'layers' })).toEqual({ show: true, items: ['layers'], open: 'layers' })
    expect(resolveRightBar(off, undefined)).toBe(off)
  })

  it('leaves out items it does not know', () => {
    expect(resolveRightBar(off, { items: ['layers', 'watchlist' as never] }).items).toEqual(['layers'])
    expect(resolveRightBar(off, { items: [] }).items).toEqual([])
  })
})
