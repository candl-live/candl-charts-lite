/**
 * A workspace's desktops as plain JSON: what getState gives, what the browser
 * keeps, and what a host's load and save hooks see. Each desktop holds its
 * layout, its sync settings, where its dividers were dragged, which chart is
 * active (and whether it fills the grid), and every chart's state as
 * Chart.getState gives it: symbol, period, look, indicators, drawings and time
 * window. Charts past the layout's count are kept for when it grows again.
 */
import type { ChartState } from '../api/state'
import { isLayoutId, type LayoutId } from './layouts'
import { syncFrom, type LayoutSync } from './sync'

export const WORKSPACE_STATE_VERSION = 1
/** Where the browser keeps a workspace's desktops unless `desktops.key` names another place. */
export const STORAGE_KEY = 'candl-charts.workspace.v1'
export const DEFAULT_DESKTOP_ID = 'default'
export const MAX_DESKTOPS = 50
export const MAX_NAME = 40

export interface DesktopState {
  id: string
  name: string
  layout: LayoutId
  sync: LayoutSync
  /** The track weights its dividers were dragged to, for its layout; null for the layout's own. */
  sizes: { cols: number[]; rows: number[] } | null
  /** The active chart's slot. */
  active: number
  /** The active chart fills the grid. */
  maximized: boolean
  /** Each slot's chart, in reading order; past the layout's count, kept for when it grows. */
  charts: ChartState[]
}

export interface WorkspaceState {
  version: 1
  /** The desktop shown. */
  active: string
  desktops: DesktopState[]
}

export type DesktopErrorCode = 'taken' | 'max' | 'locked' | 'missing'

/** A desktop change that can't be made: a name taken, too many desktops, Default or the last one deleted, no such desktop. */
export class DesktopError extends Error {
  constructor(readonly code: DesktopErrorCode, readonly detail = '') {
    super(code)
    this.name = 'DesktopError'
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Something Chart.setState may take: version 1 with its lists (the chart checks the rest). */
const isChartState = (value: unknown): value is ChartState =>
  isRecord(value) && value.version === 1 && Array.isArray(value.indicators) && Array.isArray(value.drawings)

export const isDesktopId = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9]{1,24}$/.test(id)

/** A name as kept: spaces folded, at most MAX_NAME characters; `fallback` when nothing is left. */
export function cleanName(name: unknown, fallback: string): string {
  const text = typeof name === 'string' ? [...name.trim().replace(/\s+/g, ' ')].slice(0, MAX_NAME).join('').trim() : ''
  return text || fallback
}

/** `base`, or "base 2", "base 3"… when another desktop has that name (letter case aside), so the menu never shows two alike. */
export function uniqueName(state: WorkspaceState, base: string, exceptId?: string): string {
  const taken = new Set(state.desktops.filter((desktop) => desktop.id !== exceptId).map((desktop) => desktop.name.toLocaleLowerCase()))
  const name = cleanName(base, 'Desktop')
  if (!taken.has(name.toLocaleLowerCase())) return name
  for (let n = 2; ; n += 1) {
    const candidate = `${[...name].slice(0, MAX_NAME - String(n).length - 1).join('').trim()} ${n}`
    if (!taken.has(candidate.toLocaleLowerCase())) return candidate
  }
}

/** A new desktop id: 12 letters and digits. */
export function newDesktopId(): string {
  const bytes = new Uint8Array(8)
  globalThis.crypto.getRandomValues(bytes)
  return [...bytes].map((byte) => byte.toString(36).padStart(2, '0')).join('').slice(0, 12)
}

function desktopFrom(raw: unknown, index: number, seen: Set<string>): DesktopState | null {
  if (!isRecord(raw)) return null
  const id = isDesktopId(raw.id) && !seen.has(raw.id) ? raw.id : index === 0 && !seen.has(DEFAULT_DESKTOP_ID) ? DEFAULT_DESKTOP_ID : null
  if (!id) return null
  seen.add(id)
  const charts = Array.isArray(raw.charts) ? raw.charts.filter(isChartState) : []
  const sizes = isRecord(raw.sizes) && Array.isArray(raw.sizes.cols) && Array.isArray(raw.sizes.rows)
    && [...raw.sizes.cols, ...raw.sizes.rows].every((value) => typeof value === 'number' && Number.isFinite(value) && value > 0)
    ? { cols: [...raw.sizes.cols] as number[], rows: [...raw.sizes.rows] as number[] } : null
  return {
    id,
    name: cleanName(raw.name, id === DEFAULT_DESKTOP_ID ? 'Default' : 'Desktop'),
    layout: isLayoutId(raw.layout) ? raw.layout : '1',
    sync: syncFrom(raw.sync),
    sizes,
    active: Number.isInteger(raw.active) && (raw.active as number) >= 0 ? raw.active as number : 0,
    maximized: raw.maximized === true,
    charts,
  }
}

/**
 * A workspace state from anything a page kept, checked part by part:
 * - this version's `{ version: 1, active, desktops }`;
 * - a list of desktops (as an early host may have kept them);
 * - a single chart's getState, which becomes a desktop with that one chart.
 * Throws a TypeError for anything else, and for a state from a later version.
 */
export function readWorkspaceState(raw: unknown): WorkspaceState {
  if (isChartState(raw) && 'symbol' in raw) raw = { version: 1, desktops: [{ id: DEFAULT_DESKTOP_ID, name: 'Default', layout: '1', charts: [raw] }] }
  if (Array.isArray(raw)) raw = { version: 1, desktops: raw }
  if (!isRecord(raw) || !Array.isArray(raw.desktops)) throw new TypeError('setState needs what getState gave')
  const version = raw.version ?? 1
  if (version !== WORKSPACE_STATE_VERSION) throw new TypeError(`setState: this workspace state is version ${String(version)}; this package reads version ${WORKSPACE_STATE_VERSION}`)
  const seen = new Set<string>()
  const desktops = raw.desktops.map((desktop, index) => desktopFrom(desktop, index, seen)).filter((desktop): desktop is DesktopState => desktop !== null).slice(0, MAX_DESKTOPS)
  if (desktops.length === 0) throw new TypeError('setState: a workspace state needs at least one desktop')
  const active = typeof raw.active === 'string' && seen.has(raw.active) ? raw.active : desktops[0]!.id
  return { version: 1, active, desktops }
}

/** A fresh desktop: one chart, given as its state (or none yet), on layout 1. */
export function blankDesktop(id: string, name: string, chart: ChartState | null, sync?: LayoutSync): DesktopState {
  return { id, name, layout: '1', sync: syncFrom(sync), sizes: null, active: 0, maximized: false, charts: chart ? [chart] : [] }
}

/** The state with a desktop added at the end: `from` (a copy of another, with a new id and name) or a blank one. */
export function addDesktop(state: WorkspaceState, name: string, from: DesktopState): WorkspaceState {
  if (state.desktops.length >= MAX_DESKTOPS) throw new DesktopError('max', String(MAX_DESKTOPS))
  const clean = cleanName(name, uniqueName(state, from.name))
  if (state.desktops.some((desktop) => desktop.name.toLocaleLowerCase() === clean.toLocaleLowerCase())) throw new DesktopError('taken', clean)
  let id = newDesktopId()
  while (state.desktops.some((desktop) => desktop.id === id)) id = newDesktopId()
  const desktop: DesktopState = { ...structuredClone(from), id, name: clean }
  return { ...state, desktops: [...state.desktops, desktop] }
}

export function renameDesktop(state: WorkspaceState, id: string, name: string): WorkspaceState {
  const desktop = state.desktops.find((entry) => entry.id === id)
  if (!desktop) throw new DesktopError('missing', id)
  const clean = cleanName(name, desktop.name)
  if (state.desktops.some((entry) => entry.id !== id && entry.name.toLocaleLowerCase() === clean.toLocaleLowerCase())) throw new DesktopError('taken', clean)
  return { ...state, desktops: state.desktops.map((entry) => (entry.id === id ? { ...entry, name: clean } : entry)) }
}

/** Whether a desktop may be deleted: not Default, and never the last one. */
export const canRemove = (state: WorkspaceState, id: string): boolean => id !== DEFAULT_DESKTOP_ID && state.desktops.length > 1

/** The state without desktop `id`; the one shown moves to the desktop before it when it was that one. */
export function removeDesktop(state: WorkspaceState, id: string): WorkspaceState {
  const at = state.desktops.findIndex((desktop) => desktop.id === id)
  if (at < 0) throw new DesktopError('missing', id)
  if (!canRemove(state, id)) throw new DesktopError('locked', state.desktops[at]!.name)
  const desktops = state.desktops.filter((desktop) => desktop.id !== id)
  return { ...state, desktops, active: state.active === id ? desktops[Math.max(0, at - 1)]!.id : state.active }
}

// ----- the browser's storage --------------------------------------------------------

function local(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** What the browser kept under `key`, or null (nothing, unreadable, or from a later version: that one with a warning). */
export function loadLocal(key: string): WorkspaceState | null {
  try {
    const text = local()?.getItem(key)
    return text ? readWorkspaceState(JSON.parse(text)) : null
  } catch (error) {
    console.warn(`[candl-charts] the workspace saved under ${key} could not be read, so it starts afresh`, error)
    return null
  }
}

/** Keep `state` under `key`; false when the browser refused (full, blocked). */
export function saveLocal(key: string, state: WorkspaceState): boolean {
  try {
    const storage = local()
    if (!storage) return false
    storage.setItem(key, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}
