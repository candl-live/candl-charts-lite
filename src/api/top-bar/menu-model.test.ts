import { afterEach, describe, expect, it, vi } from 'vitest'
import { setLocale } from '../../core/locale'
import type { ChartIndicator } from '../chart'
import { builtinIndicators, defineCustomIndicator, type IndicatorInfo } from '../indicators'
import { customIndicators, groupEntries, menuEntries, MenuActions, parseInput, popupSections, resolveMenuOptions, searchEntries, toggledFavourite, type MenuChart } from './menu-model'
import { uiWords } from './words'

const builtins = builtinIndicators()
const custom: IndicatorInfo = { name: 'MID_10', aliases: [], title: 'MID_10', pane: 'main', category: 'Custom', params: { length: 10 } }
const names = (entries: ReadonlyArray<{ name: string }>): string[] => entries.map((entry) => entry.name)

afterEach(() => vi.restoreAllMocks())

describe('what the indicator menu lists', () => {
  it('by default: every built-in, then the custom indicators, none a favourite', () => {
    const entries = menuEntries(builtins, [custom], resolveMenuOptions(undefined, builtins, [custom]))
    expect(entries).toHaveLength(builtins.length + 1)
    expect(entries.at(-1)).toMatchObject({ name: 'MID_10', custom: true })
    expect(entries.some((entry) => entry.favorite)).toBe(false)
  })

  it('include and exclude take names and aliases, any case; custom: false leaves the custom ones out', () => {
    const settings = resolveMenuOptions({ include: ['ma', 'BB', 'RSI', 'MACD'], exclude: ['macd'], custom: false }, builtins, [custom])
    expect(names(menuEntries(builtins, [custom], settings))).toEqual(['SMA', 'BOLL', 'RSI'])
  })

  it('a name it does not know is left out, with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const settings = resolveMenuOptions({ include: ['RSI', 'NOPE'], favorites: 'RSI' as never }, builtins, [])
    expect([...(settings.include ?? [])]).toEqual(['RSI'])
    expect(settings.favorites).toEqual([])
    expect(warn).toHaveBeenCalledTimes(2)
  })

  it('favourites go first, in the order given, under their own heading; the rest by category', () => {
    const settings = resolveMenuOptions({ favorites: ['MID_10', 'rsi', 'VOLUME'] }, builtins, [custom])
    const groups = groupEntries(menuEntries(builtins, [custom], settings), 'Favorites', settings.favorites)
    expect(groups[0]).toMatchObject({ key: 'favorites', title: 'Favorites' })
    expect(names(groups[0].entries)).toEqual(['MID_10', 'RSI', 'VOL'])
    expect(groups.slice(1).flatMap((group) => names(group.entries))).not.toContain('RSI')
    expect(groups.find((group) => group.key === 'Moving averages')?.entries[0].name).toBe('SMA')
    // MID_10, the one custom indicator, is a favourite: no Custom heading.
    expect(groups.map((group) => group.key)).not.toContain('Custom')
  })

  it('lists the custom indicators made on this page, with their inputs and pane', () => {
    defineCustomIndicator('MENU_TEST', () => [], { pane: 'main', params: { length: 5 } })
    expect(customIndicators().find((entry) => entry.name === 'MENU_TEST')).toEqual({ name: 'MENU_TEST', aliases: [], title: 'MENU_TEST', pane: 'main', category: 'Custom', params: { length: 5 } })
  })
})

describe('searching the menu', () => {
  const entries = menuEntries(builtins, [custom], resolveMenuOptions(undefined, builtins, [custom]))

  it('finds by name, alias or full name, in any case; exact names first', () => {
    expect(names(searchEntries(entries, 'rsi'))[0]).toBe('RSI')
    expect(names(searchEntries(entries, 'Bollinger'))[0]).toBe('BOLL')
    expect(names(searchEntries(entries, 'relative strength'))).toContain('RSI')
    expect(names(searchEntries(entries, 'mid'))).toContain('MID_10')
    expect(names(searchEntries(entries, 'MA'))[0]).toBe('SMA')
  })

  it('an empty search finds everything; a search that matches nothing finds nothing', () => {
    expect(searchEntries(entries, '  ')).toHaveLength(entries.length)
    expect(searchEntries(entries, 'zzzz-nothing')).toEqual([])
  })
})

describe('the inputs typed in the menu', () => {
  it('take numbers, with a point or a comma', () => {
    expect(parseInput('14')).toBe(14)
    expect(parseInput(' 2.5 ')).toBe(2.5)
    expect(parseInput('2,5')).toBe(2.5)
    expect(parseInput('-1')).toBe(-1)
    expect(parseInput('1e3')).toBe(1000)
  })

  it('refuse anything else', () => {
    for (const text of ['', 'abc', '1.2.3', '14px', 'NaN', 'Infinity']) expect(parseInput(text), text).toBeNull()
  })
})

/** A chart's indicator methods, kept in memory. */
function fakeChart(): MenuChart & { list: ChartIndicator[] } {
  let next = 0
  const chart = {
    list: [] as ChartIndicator[],
    createIndicator(name: string) {
      const info = builtins.find((entry) => entry.name === name)
      if (!info) return null
      const id = `i${++next}`
      chart.list.push({ id, name, params: { ...info.params }, pane: info.pane, visible: true })
      return id
    },
    removeIndicator(id: string) {
      const before = chart.list.length
      chart.list = chart.list.filter((entry) => entry.id !== id)
      return chart.list.length < before
    },
    setIndicatorVisible(id: string, visible: boolean) {
      const found = chart.list.find((entry) => entry.id === id)
      if (found) found.visible = visible
      return !!found
    },
    updateIndicator: vi.fn((id: string, changes: { params?: Record<string, number | boolean> }) => {
      const found = chart.list.find((entry) => entry.id === id)
      if (found) Object.assign(found.params, changes.params)
      return !!found
    }),
    getIndicators: () => chart.list.map((entry) => ({ ...entry, params: { ...entry.params } })),
  }
  return chart
}

describe('what the menu does to the chart', () => {
  it('adds, hides and shows, edits an input and removes, through the chart\'s methods', () => {
    const chart = fakeChart()
    const actions = new MenuActions(chart)
    const id = actions.add('RSI') as string
    expect(actions.list().map((entry) => entry.name)).toEqual(['RSI'])
    expect(actions.add('NOPE')).toBeNull()
    expect(actions.toggle(id)).toBe(false)
    expect(chart.list[0].visible).toBe(false)
    expect(actions.toggle(id)).toBe(true)
    expect(actions.setInput(id, 'period', '21')).toBe(true)
    expect(chart.list[0].params.period).toBe(21)
    expect(chart.updateIndicator).toHaveBeenCalledWith(id, { params: { period: 21 } })
    expect(actions.remove(id)).toBe(true)
    expect(actions.list()).toEqual([])
  })

  it('an input that is not a number, or not one of the indicator\'s, changes nothing', () => {
    const chart = fakeChart()
    const actions = new MenuActions(chart)
    const id = actions.add('RSI') as string
    expect(actions.setInput(id, 'period', 'abc')).toBe(false)
    expect(actions.setInput(id, 'nope', '3')).toBe(false)
    expect(actions.setInput('missing', 'period', '3')).toBe(false)
    // The same value again: nothing to change, and no call.
    expect(actions.setInput(id, 'period', '14')).toBe(true)
    expect(chart.updateIndicator).not.toHaveBeenCalled()
    expect(actions.toggle('missing')).toBe(false)
  })
})

describe('the menu\'s words', () => {
  afterEach(() => setLocale({}))

  it('are English until setLocale gives others, with no warning for them', () => {
    expect(uiWords().indicators).toBe('Indicators')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    setLocale({ words: { indicators: 'Indikatoren', searchIndicators: 'Suchen' } })
    expect(warn).not.toHaveBeenCalled()
    expect(uiWords()).toMatchObject({ indicators: 'Indikatoren', searchIndicators: 'Suchen', onTheChart: 'On the chart' })
  })
})

describe('the indicator popup\'s sections', () => {
  const settings = resolveMenuOptions({ include: ['MA', 'EMA', 'RSI', 'MACD'] }, builtins, [custom])
  const entries = menuEntries(builtins, [custom], settings)
  const rank = (name: string): number => ['SMA', 'EMA', 'RSI', 'MACD'].indexOf(name)

  it('favourites first in starring order, then every built-in the most used first; custom ones are on their own tab', () => {
    const sections = popupSections(entries, ['RSI', 'SMA'], '', rank)
    expect(sections.map((section) => section.key)).toEqual(['favourites', 'all'])
    expect(names(sections[0].entries)).toEqual(['RSI', 'SMA'])
    expect(names(sections[1].entries)).toEqual(['SMA', 'EMA', 'RSI', 'MACD'])
    expect(popupSections(entries, [], '', rank).map((section) => section.key)).toEqual(['all'])
  })

  it('a search is one ranked list of results', () => {
    const [results] = popupSections(entries, ['RSI'], 'ma', rank)
    expect(results.key).toBe('results')
    expect(names(results.entries)[0]).toBe('SMA')
  })

  it('a star toggles', () => {
    expect(toggledFavourite(['RSI'], 'SMA')).toEqual(['RSI', 'SMA'])
    expect(toggledFavourite(['RSI', 'SMA'], 'RSI')).toEqual(['SMA'])
  })
})
