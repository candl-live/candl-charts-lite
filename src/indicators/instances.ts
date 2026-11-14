/**
 * Indicators on a chart, as the desktop's Indicators dialog and the phone's
 * Indicators drawer both handle them: a new copy's id and colour, saving a
 * chart's list, the starred favourites and the folded groups, and the badge
 * and input summary each built-in's row shows.
 */
import { workspaceStorage } from '../core/storage'
import { loadIndicatorDefaults } from './defaults'
import { defaultParams, type IndicatorInstance } from './runtime'
import type { IndicatorDef } from './types'

/** Colors handed to 2nd, 3rd… instances of the same line indicator. */
export const INSTANCE_PALETTE = ['#5b8def', '#f59e0b', '#a855f7', '#ec4899', '#14b8a6', '#84cc16']
let instanceCounter = 0

/** The most indicators one chart carries (the original's own limit). */
export const MAX_INDICATORS_PER_CHART = 25

/** What a chart says when a 26th indicator is asked for. */
export const INDICATOR_LIMIT_NOTE = `A chart can have up to ${MAX_INDICATORS_PER_CHART} indicators. Remove one to add another.`

export function newInstanceUid(indicatorId: string): string {
  instanceCounter += 1
  return `${indicatorId}-${Date.now().toString(36)}-${instanceCounter.toString(36)}`
}

export function instancePaletteColor(priorSiblings: number): string | undefined {
  if (priorSiblings === 0) return undefined
  return INSTANCE_PALETTE[(priorSiblings - 1) % INSTANCE_PALETTE.length]
}

/** A new copy of indicator `id`: `params`, with its saved defaults ("Save as
 *  default") over them, and its saved look; the first copy keeps its script's
 *  colour, the next take the palette's. */
export function newCopy(id: string, params: Record<string, number>, existing: readonly IndicatorInstance[]): IndicatorInstance {
  const siblings = existing.filter((instance) => instance.id === id).length
  const { params: saved, ...display } = loadIndicatorDefaults(id) ?? { params: {} }
  // A built-in takes saved values for the inputs it has; a script of your own declares them as it runs.
  const known = Object.keys(params)
  const merged = { ...params }
  for (const [key, value] of Object.entries(saved)) if (known.length === 0 || known.includes(key)) merged[key] = value
  return { uid: newInstanceUid(id), id, params: merged, color: instancePaletteColor(siblings), ...display }
}

/** A new copy of a built-in: its default inputs, or its saved defaults. */
export function newInstance(definition: IndicatorDef, existing: readonly IndicatorInstance[]): IndicatorInstance {
  return newCopy(definition.id, defaultParams(definition), existing)
}

export function saveIndicators(instances: readonly IndicatorInstance[], key: string): void {
  try {
    workspaceStorage.setItem(key, JSON.stringify(instances))
  } catch {
    // Storage may be unavailable in an embedded/private browser context.
  }
}

export const COLLAPSED_GROUPS_KEY = 'candl.indicator-groups-collapsed.v1'
export const FAVOURITES_KEY = 'candl.indicator-favourites.v1'
export const FAVOURITES_GROUP = 'Favourites'
export const ALL_GROUP = 'All indicators'

/** Built-in ids the user starred, in the order they starred them; remembered in this browser. */
export function loadFavourites(): string[] {
  try {
    const stored: unknown = JSON.parse(workspaceStorage.getItem(FAVOURITES_KEY) ?? '[]')
    return Array.isArray(stored) ? stored.filter((value): value is string => typeof value === 'string').slice(0, 200) : []
  } catch {
    return []
  }
}

export function saveFavourites(ids: readonly string[]): void {
  try {
    workspaceStorage.setItem(FAVOURITES_KEY, JSON.stringify(ids))
  } catch {
    // Storage can be unavailable in embedded/private browser contexts.
  }
}

/** Menu groups the user has collapsed, remembered in this browser. */
export function loadCollapsedGroups(): Set<string> {
  try {
    const stored: unknown = JSON.parse(workspaceStorage.getItem(COLLAPSED_GROUPS_KEY) ?? '[]')
    return new Set(Array.isArray(stored) ? stored.filter((value): value is string => typeof value === 'string') : [])
  } catch {
    return new Set()
  }
}

export function saveCollapsedGroups(groups: ReadonlySet<string>): void {
  try {
    workspaceStorage.setItem(COLLAPSED_GROUPS_KEY, JSON.stringify([...groups]))
  } catch {
    // Storage can be unavailable in embedded/private browser contexts.
  }
}

/** Badges for titles too long for the 46px badge, where initials or a cut
 *  wouldn't read (Supertrend was "Supert", ADR (bars) "A("). */
const BADGE_CODES: Record<string, string> = {
  Supertrend: 'ST', Ichimoku: 'ICH', Technicals: 'TECH', Chandelier: 'CE', Alligator: 'ALG',
  Sessions: 'SESS', Fractals: 'FRAC', ChopZone: 'CZ', ChandeMO: 'CMO', AroonOsc: 'AROSC',
  BBTrend: 'BBT', BBPower: 'BBP', 'ADR (bars)': 'ADRB', '24h Vol': '24H', 'RSI Div': 'RSID',
  'CK Stop': 'CKS', 'MA Cross': 'MAC', 'Stoch RSI': 'SRSI', 'MA Ribbon': 'MAR', 'Woodies CCI': 'WCCI',
  'MA2Line Cross': 'MA2X', 'MAvg Cross': 'MAX', 'Pivots HL': 'PHL', 'RCI Ribbon': 'RCIR', 'Chaikin Osc': 'CHO',
}

/** A menu badge that fits: short titles as-is, known long ones by their code,
 *  other multi-word ones as initials (McGinley Dynamic → MD). */
export function badgeText(shortLabel: string): string {
  if (shortLabel.length <= 6) return shortLabel
  const code = BADGE_CODES[shortLabel]
  if (code) return code
  const words = shortLabel.split(/[\s/]+/).map((word) => word.replace(/[^A-Za-z0-9]/g, '')).filter(Boolean)
  if (words.length > 1) return words.slice(0, 4).map((word) => word[0].toUpperCase()).join('')
  return shortLabel.slice(0, 6)
}

export function parameterSummary(definition: IndicatorDef, values = defaultParams(definition)): string {
  if (definition.params.length === 0) return 'No inputs'
  return definition.params.map((param) => {
    const value = values[param.key] ?? param.default
    const display = param.options?.find((option) => option.value === value)?.label ?? value
    return `${param.label} ${display}`
  }).join(' · ')
}
