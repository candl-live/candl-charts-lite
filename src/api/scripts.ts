// The page's saved scripts (the indicator editor's list): kept in localStorage under candl-charts.scripts.v1 unless a
// chart turned that off, or handed in by the page. Each is an indicator other charts can add by its name, 'script:<id>'.
// Its inputs come from the script engine once it has looked at the script (its chunk, fetched when first needed).
import { defineIndicator } from '../indicators/extras'
import type { IndicatorDef } from '../indicators/types'
import type { IndicatorPane } from './indicators'
import type { Chart } from './chart'
import type { IndicatorMenuOptions } from './top-bar-options'

/** A script in the saved list. */
export interface CustomScript {
  id: string
  /** Its name in the list and the legend (at most 80 characters). */
  name: string
  /** Its code, in the script language. */
  source: string
  /** Where it draws: over the price ('main') or in a pane of its own ('separate'). */
  pane: IndicatorPane
  /** When it was last saved, in milliseconds. */
  updatedAt: number
}

export const SCRIPTS_KEY = 'candl-charts.scripts.v1'
export const SCRIPT_PREFIX = 'script:'
type Runtime = { scriptDefinition(script: CustomScript, base: IndicatorDef): IndicatorDef; onDeclarationsChange(listener: () => void): () => void }

let saved: Map<string, CustomScript> | null = null
let storage = true
let runtime: Runtime | null = null
const listeners = new Set<(scripts: CustomScript[]) => void>()

/** A script as the list keeps it, or null when `value` isn't one. */
export function normalizeScript(value: unknown): CustomScript | null {
  const { id, name, source, pane, updatedAt } = (value ?? {}) as Record<string, unknown>
  if (typeof id !== 'string' || !id || id.length > 120 || typeof name !== 'string' || !name.trim() || typeof source !== 'string' || source.length > 4e4) return null
  return { id, name: [...name.trim()].slice(0, 80).join(''), source, pane: pane === 'main' ? 'main' : 'separate', updatedAt: Number(updatedAt) || Date.now() }
}

function list(): Map<string, CustomScript> {
  if (!saved) {
    let stored: unknown = []
    try {
      if (storage) stored = JSON.parse(localStorage.getItem(SCRIPTS_KEY) ?? '[]')
    } catch { /* storage the page may not use */ }
    saved = new Map()
    for (const script of Array.isArray(stored) ? stored : []) put(script, true)
  }
  return saved
}

/** The indicator a script is: drawn by the script engine in its workers, as a built-in is. */
function define(script: CustomScript): void {
  // Its code is `script` once the engine is here (with its hash, as the workers keep it); `source` until then, for the legend's { }.
  const base: IndicatorDef = {
    id: SCRIPT_PREFIX + script.id, label: script.name, shortLabel: script.name, placement: script.pane === 'main' ? 'overlay' : 'pane',
    params: [], category: 'Custom', source: script.source, compute: () => [],
  }
  defineIndicator(runtime ? runtime.scriptDefinition(script, base) : base)
}

function put(value: unknown, quiet = false): CustomScript | null {
  const script = normalizeScript(value)
  if (!script) return null
  list().set(script.id, script)
  define(script)
  if (!quiet) changed()
  return script
}

function changed(): void {
  const scripts = getScripts()
  try {
    if (storage) localStorage.setItem(SCRIPTS_KEY, JSON.stringify(scripts))
  } catch { /* full, or not allowed */ }
  for (const listener of [...listeners]) listener(scripts)
}

/** The saved scripts, the last saved first. */
export const getScripts = (): CustomScript[] => [...list().values()].sort((a, b) => b.updatedAt - a.updatedAt).map((script) => ({ ...script }))

export const getScript = (id: string): CustomScript | null => {
  const script = list().get(id)
  return script ? { ...script } : null
}

/** Save a script (a new one without an id); its indicators on every chart run the new code. */
export function saveScript(script: Partial<CustomScript> & { source: string }): CustomScript {
  const id = script.id ?? `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  const done = put({ name: 'Untitled indicator', pane: 'separate', ...script, id, updatedAt: Date.now() })
  if (!done) throw new TypeError('saveCustomScript needs { source }')
  return { ...done }
}

/** Take a script out of the list: its indicators leave every chart. */
export function removeScript(id: string): boolean {
  if (!list().delete(id)) return false
  changed()
  return true
}

/** Be told the whole list whenever it changes; returns a function that stops it. */
export function watchScripts(listener: (scripts: CustomScript[]) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The script engine arrived: the scripts take the inputs it finds in them, now and whenever it looks again. */
export function useScriptRuntime(next: Runtime): void {
  if (runtime) return
  runtime = next
  const all = (): void => list().forEach(define)
  next.onDeclarationsChange(all)
  all()
}

/** A chart's part in the list: the options it was made with, and its indicators of a script that was removed. */
export function bindScripts(chart: Chart, options: IndicatorMenuOptions = {}): () => void {
  if (options.storeScripts === false) storage = false
  if (Array.isArray(options.scripts)) {
    saved = new Map()
    options.scripts.forEach((script) => put(script, true))
  }
  list()
  return watchScripts((scripts) => {
    for (const { id, name } of chart.getIndicators()) if (name.startsWith(SCRIPT_PREFIX) && !list().has(name.slice(7))) chart.removeIndicator(id)
    options.onScriptsChange?.(scripts)
  })
}
