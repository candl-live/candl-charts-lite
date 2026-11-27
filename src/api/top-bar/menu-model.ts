// What the indicator menu lists and does, apart from how it looks: which
// indicators it offers, in what order, what a search finds, and the changes it
// makes through the chart's own methods.
import type { ChartIndicator } from '../chart'
import { definedIndicator } from '../../indicators/extras'
import { customIndicatorIds, type IndicatorInfo } from '../indicators'
import type { IndicatorMenuOptions } from '../top-bar-options'
import type { IndicatorParams, UpdateIndicatorOptions } from '../indicator-update'

/** One indicator the menu offers. */
export interface MenuEntry extends IndicatorInfo {
  favorite: boolean
  custom: boolean
}

/** A heading and what is under it. */
export interface MenuGroup {
  /** 'favorites' for the favourites, else the category's name. */
  key: string
  title: string
  entries: MenuEntry[]
}

/** The options as the menu uses them: names in their canonical form (built-ins by name, aliases resolved). */
export interface MenuSettings {
  include: ReadonlySet<string> | null
  exclude: ReadonlySet<string>
  favorites: readonly string[]
  custom: boolean
}

/** The chart methods the menu uses. */
export interface MenuChart {
  createIndicator(name: string): string | null
  removeIndicator(id: string): boolean
  setIndicatorVisible(id: string, visible: boolean): boolean
  updateIndicator(id: string, changes: UpdateIndicatorOptions): boolean
  getIndicators(): ChartIndicator[]
}

const warn = (message: string): void => console.warn(`[candl-charts] indicatorMenu: ${message}`)

/** A name as the menu matches it: a built-in's name for it or any alias, any case; a custom indicator's as it was made. */
function canonical(name: string, builtins: readonly IndicatorInfo[], customs: readonly IndicatorInfo[]): string | null {
  const key = name.trim()
  if (customs.some((entry) => entry.name === key)) return key
  const upper = key.toUpperCase()
  return builtins.find((entry) => entry.name === upper || entry.aliases.includes(upper))?.name ?? null
}

/** The menu's options, read: names it doesn't know are left out, with a warning. */
export function resolveMenuOptions(options: IndicatorMenuOptions | undefined, builtins: readonly IndicatorInfo[], customs: readonly IndicatorInfo[]): MenuSettings {
  const names = (list: unknown, what: string): string[] | null => {
    if (list === undefined) return null
    if (!Array.isArray(list)) {
      warn(`${what} takes a list of indicator names`)
      return null
    }
    const out: string[] = []
    for (const name of list) {
      const found = typeof name === 'string' ? canonical(name, builtins, customs) : null
      if (found === null) warn(`${what}: no indicator is called "${String(name)}"`)
      else if (!out.includes(found)) out.push(found)
    }
    return out
  }
  const include = names(options?.include, 'include')
  return {
    include: include ? new Set(include) : null,
    exclude: new Set(names(options?.exclude, 'exclude') ?? []),
    favorites: names(options?.favorites, 'favorites') ?? [],
    custom: options?.custom !== false,
  }
}

/** The custom indicators made on this page (createCustomIndicator), as the menu lists them. */
export function customIndicators(): IndicatorInfo[] {
  const out: IndicatorInfo[] = []
  for (const [name, id] of customIndicatorIds()) {
    const definition = definedIndicator(id)
    if (!definition) continue
    out.push({
      name, aliases: [], title: name, pane: definition.placement === 'overlay' ? 'main' : 'separate', category: 'Custom',
      params: Object.fromEntries(definition.params.map((param) => [param.key, param.default as number])),
    })
  }
  return out
}

/** What the menu offers: the built-ins it may list, then the custom indicators, favourites marked. */
export function menuEntries(builtins: readonly IndicatorInfo[], customs: readonly IndicatorInfo[], settings: MenuSettings): MenuEntry[] {
  const listed = builtins.filter((entry) => (settings.include === null || settings.include.has(entry.name)) && !settings.exclude.has(entry.name))
  const entries: MenuEntry[] = listed.map((entry) => ({ ...entry, favorite: settings.favorites.includes(entry.name), custom: false }))
  if (settings.custom) for (const entry of customs) entries.push({ ...entry, favorite: settings.favorites.includes(entry.name), custom: true })
  return entries
}

/**
 * The entries a search finds, by name, alias or full name, any case: exact
 * names first, then names and aliases that start with it, then the rest that
 * hold it anywhere. An empty search finds everything, in order.
 */
export function searchEntries(entries: readonly MenuEntry[], query: string): MenuEntry[] {
  const q = query.trim().toLowerCase()
  if (q === '') return [...entries]
  const rank = (entry: MenuEntry): number => {
    const names = [entry.name, ...entry.aliases].map((name) => name.toLowerCase())
    if (names.includes(q)) return 0
    if (names.some((name) => name.startsWith(q))) return 1
    if (entry.title.toLowerCase().split(/[\s/()-]+/).some((word) => word.startsWith(q))) return 2
    if (names.some((name) => name.includes(q)) || entry.title.toLowerCase().includes(q)) return 3
    return -1
  }
  return entries
    .map((entry, index) => ({ entry, index, rank: rank(entry) }))
    .filter((found) => found.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((found) => found.entry)
}

/**
 * Under headings: the favourites first (in the order they were given), then
 * each category in the order its first entry comes. While searching, each
 * heading keeps its entries in the order the search ranked them.
 */
export function groupEntries(entries: readonly MenuEntry[], favoritesTitle: string, favoriteOrder: readonly string[] = [], searching = false): MenuGroup[] {
  const groups: MenuGroup[] = []
  const favorites = entries.filter((entry) => entry.favorite)
  if (!searching) favorites.sort((a, b) => favoriteOrder.indexOf(a.name) - favoriteOrder.indexOf(b.name))
  if (favorites.length > 0) groups.push({ key: 'favorites', title: favoritesTitle, entries: favorites })
  const byCategory = new Map<string, MenuGroup>()
  for (const entry of entries) {
    if (entry.favorite) continue
    let group = byCategory.get(entry.category)
    if (!group) {
      group = { key: entry.category, title: entry.category, entries: [] }
      byCategory.set(entry.category, group)
      groups.push(group)
    }
    group.entries.push(entry)
  }
  return groups
}

/** What an input box holds, as an input's value: a finite number, or null. */
export function parseInput(text: string): number | null {
  const trimmed = String(text).trim().replace(',', '.')
  if (trimmed === '' || !/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(trimmed)) return null
  const value = Number(trimmed)
  return Number.isFinite(value) ? value : null
}

/** The menu's changes, made through the chart's methods (each one emits the chart's indicatorChange). */
export class MenuActions {
  constructor(private readonly chart: MenuChart) {}

  /** Add an indicator by name; its id, or null when it can't be added. */
  add(name: string): string | null {
    return this.chart.createIndicator(name)
  }

  remove(id: string): boolean {
    return this.chart.removeIndicator(id)
  }

  /** Show a hidden indicator, or hide a shown one; whether it shows now. */
  toggle(id: string): boolean {
    const indicator = this.chart.getIndicators().find((entry) => entry.id === id)
    if (!indicator) return false
    this.chart.setIndicatorVisible(id, !indicator.visible)
    return !indicator.visible
  }

  /** Set one input from what was typed; false (and nothing changed) when it isn't a number. */
  setInput(id: string, key: string, text: string): boolean {
    const value = parseInput(text)
    const indicator = this.chart.getIndicators().find((entry) => entry.id === id)
    if (value === null || !indicator || !(key in indicator.params)) return false
    if (indicator.params[key] === value) return true
    const params: IndicatorParams = { [key]: value }
    return this.chart.updateIndicator(id, { params })
  }

  /** What is on the chart now. */
  list(): ChartIndicator[] {
    return this.chart.getIndicators()
  }
}

// ----- the popup's lists: favourites, then every built-in, most used first ----------

/** Where the stars a viewer gives are kept, in this browser. */
export const FAVOURITES_KEY = 'candl-charts.indicator-favourites.v1'

/** The starred indicators, by name, in starring order: the viewer's own once they starred one, else the option's. */
export function loadFavourites(given: readonly string[]): string[] {
  try {
    const raw = globalThis.localStorage?.getItem(FAVOURITES_KEY)
    const saved: unknown = raw ? JSON.parse(raw) : null
    if (Array.isArray(saved)) return saved.filter((name): name is string => typeof name === 'string')
  } catch {
    // Storage blocked or unreadable: the option's.
  }
  return [...given]
}

export function saveFavourites(names: readonly string[]): void {
  try {
    globalThis.localStorage?.setItem(FAVOURITES_KEY, JSON.stringify(names))
  } catch {
    // Storage blocked: the stars last until the page goes.
  }
}

/** `names` with `name` starred or unstarred. */
export const toggledFavourite = (names: readonly string[], name: string): string[] =>
  names.includes(name) ? names.filter((entry) => entry !== name) : [...names, name]

/** A section of the popup: its key, and the entries under it. */
export interface PopupSection {
  key: 'favourites' | 'all' | 'results' | 'custom'
  entries: MenuEntry[]
}

/**
 * The Built-ins tab's sections: the favourites (in starring order) when there are any, then every
 * built-in, the most used first. A search replaces them with one ranked list of results.
 */
export function popupSections(entries: readonly MenuEntry[], favourites: readonly string[], query: string, rank: (name: string) => number): PopupSection[] {
  const builtins = entries.filter((entry) => !entry.custom)
  if (query.trim() !== '') return [{ key: 'results', entries: searchEntries(builtins, query) }]
  const sections: PopupSection[] = []
  const starred = favourites.map((name) => builtins.find((entry) => entry.name === name)).filter((entry): entry is MenuEntry => entry !== undefined)
  if (starred.length > 0) sections.push({ key: 'favourites', entries: starred })
  const all = builtins.map((entry, index) => ({ entry, index })).sort((a, b) => rank(a.entry.name) - rank(b.entry.name) || a.index - b.index).map(({ entry }) => entry)
  sections.push({ key: 'all', entries: all })
  return sections
}
