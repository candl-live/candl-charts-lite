import type { IndicatorDef } from './types'
import { BUILTIN_SCRIPTS, type BuiltinScript } from './scripts'
import { scriptIndicatorDefinition } from './scripting/definition'
import { declarationFor, onDeclarationsChange } from './scripting/declarations'
import { hashSource } from './scripting/engine'
import { loadScriptOverrides, saveScriptOverrides, type ScriptOverride } from './overrides'

/**
 * Builds a def from a shipped script. A script that fails its declare pass
 * (a syntax error slipped into an original) becomes a stub that reports the
 * error on use, so one broken indicator can't take down the chart at start.
 */
function builtinDefinition(id: string, source: string): IndicatorDef {
  try {
    return scriptIndicatorDefinition(id, source)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`[candl] built-in indicator ${id} failed to load: ${message}`)
    return {
      id,
      label: `${id} (failed to load)`,
      shortLabel: id.toUpperCase(),
      placement: 'overlay',
      params: [],
      compute: () => {
        throw new Error(`Built-in indicator ${id} failed to load: ${message}`)
      },
    }
  }
}

/** Where a built-in stands for this user. */
export type BuiltinStatus =
  | { state: 'original'; version: number }
  | {
      state: 'modified'
      version: number
      baseVersion: number
      /** A newer original shipped after the user's edit was made. */
      originalUpdated: boolean
      /** The edit's declare pass failed (it still runs, and its errors show). */
      error?: string
    }

export interface OverrideStore {
  load(): ScriptOverride[]
  save(overrides: readonly ScriptOverride[]): void
}

const localStore: OverrideStore = { load: loadScriptOverrides, save: saveScriptOverrides }

/**
 * The built-in catalogue plus the user's edits of it. Originals are immutable;
 * an edit (override) replaces the original for every instance of that id, and
 * reverting deletes the edit. An edit is user code, so its declare pass runs in
 * the worker pool (scripting/declarations.ts); until it lands the edit runs
 * with the original's inputs, so the original never shows in its place.
 */
export class IndicatorRegistry {
  readonly originals: readonly IndicatorDef[]
  private readonly scripts = new Map<string, BuiltinScript>()
  private readonly originalById = new Map<string, IndicatorDef>()
  private overrides = new Map<string, ScriptOverride>()
  /** Unsaved edits on trial (the editor's Preview): never stored, and they
   *  run in place of the saved edit or the original until cleared. */
  private readonly previews = new Map<string, string>()
  private readonly memo = new Map<string, { hash: string; declared: boolean; def: IndicatorDef }>()
  private readonly listeners = new Set<() => void>()

  constructor(builtins: readonly BuiltinScript[], private readonly store: OverrideStore = localStore) {
    this.originals = builtins.map((script) => builtinDefinition(script.id, script.source))
    builtins.forEach((script, index) => {
      this.scripts.set(script.id, script)
      this.originalById.set(script.id, this.originals[index])
    })
    for (const override of store.load()) {
      if (this.scripts.has(override.builtinId)) this.overrides.set(override.builtinId, override)
    }
    onDeclarationsChange(() => {
      this.memo.clear()
      this.notify()
    })
  }

  /** The def to use for `id`: the user's edit when there is one, else the original. */
  get(id: string): IndicatorDef | undefined {
    const original = this.originalById.get(id)
    const source = this.previews.get(id) ?? this.overrides.get(id)?.source
    if (!original || source === undefined || source === this.scripts.get(id)?.source) return original
    const hash = hashSource(source)
    const result = declarationFor(source, hash)
    const declared = result?.ok === true
    const memo = this.memo.get(id)
    if (memo && memo.hash === hash && memo.declared === declared) return memo.def
    const declaration = result?.ok ? result.declaration : null
    const range = declaration ? declaration.header.range : original.range
    const def: IndicatorDef = {
      id,
      label: declaration?.header.name ?? original.label,
      shortLabel: declaration?.header.short ?? original.shortLabel,
      placement: declaration?.header.placement ?? original.placement,
      params: declaration?.params ?? original.params,
      ...(range ? { range } : {}),
      ...((declaration ? declaration.header.category : original.category) ? { category: declaration?.header.category ?? original.category } : {}),
      ...((declaration ? declaration.header.needsVolume : original.needsVolume) ? { needsVolume: true } : {}),
      script: { source, hash },
      compute: () => {
        throw new Error('An edited built-in runs only in the worker pool.')
      },
    }
    this.memo.set(id, { hash, declared, def })
    return def
  }

  /** The current def of every built-in, in menu order. */
  list(): IndicatorDef[] {
    return this.originals.map((original) => this.get(original.id) ?? original)
  }

  original(id: string): IndicatorDef | undefined {
    return this.originalById.get(id)
  }

  builtinScript(id: string): BuiltinScript | undefined {
    return this.scripts.get(id)
  }

  override(id: string): ScriptOverride | undefined {
    const override = this.overrides.get(id)
    return override ? { ...override } : undefined
  }

  /** The source that runs for `id` right now. */
  source(id: string): string | undefined {
    return this.overrides.get(id)?.source ?? this.scripts.get(id)?.source
  }

  status(id: string): BuiltinStatus | undefined {
    const script = this.scripts.get(id)
    if (!script) return undefined
    const override = this.overrides.get(id)
    if (!override) return { state: 'original', version: script.version }
    const result = declarationFor(override.source)
    return {
      state: 'modified',
      version: script.version,
      baseVersion: override.baseVersion,
      originalUpdated: override.baseVersion < script.version,
      ...(result && !result.ok ? { error: result.error } : {}),
    }
  }

  /**
   * Saves the user's edit of a built-in. Source identical to the original
   * removes the edit instead, so "modified" always means different.
   * Returns the resulting state.
   */
  saveEdit(id: string, source: string): 'modified' | 'original' {
    const script = this.scripts.get(id)
    if (!script) throw new Error(`Unknown built-in indicator "${id}".`)
    if (source === script.source) {
      this.revert(id)
      return 'original'
    }
    const previous = this.overrides.get(id)
    // Saving an edit of an outdated original keeps it marked outdated until
    // the user picks "Keep mine" or reverts; an edit made on the current
    // original is based on it.
    const baseVersion = previous ? previous.baseVersion : script.version
    this.overrides.set(id, { builtinId: id, baseVersion, source, updatedAt: Date.now() })
    this.persist()
    return 'modified'
  }

  /** Runs `source` for `id` everywhere until cleared (null), without saving
   *  it; source(), status() and the stored edits are untouched. */
  preview(id: string, source: string | null): void {
    if (!this.scripts.has(id) || (this.previews.get(id) ?? null) === source) return
    if (source === null) this.previews.delete(id)
    else this.previews.set(id, source)
    this.notify()
  }

  isPreviewing(id: string): boolean {
    return this.previews.has(id)
  }

  /** Deletes the user's edit; the shipped original runs again. */
  revert(id: string): void {
    if (!this.overrides.delete(id)) return
    this.persist()
  }

  /** "Keep mine" after a newer original shipped: the edit is now based on it. */
  keepEdit(id: string): void {
    const script = this.scripts.get(id)
    const override = this.overrides.get(id)
    if (!script || !override || override.baseVersion >= script.version) return
    this.overrides.set(id, { ...override, baseVersion: script.version })
    this.persist()
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private persist(): void {
    this.memo.clear()
    this.store.save([...this.overrides.values()])
    this.notify()
  }

  private notify(): void {
    for (const listener of [...this.listeners]) listener()
  }
}

export const registry = new IndicatorRegistry(BUILTIN_SCRIPTS)

/** The shipped originals, in menu display order (overlays first, then panes). */
export const INDICATORS: readonly IndicatorDef[] = registry.originals

/** Indicators a host defines at run time (createCustomIndicator), by id. */
const extras = new Map<string, IndicatorDef>()
const extraListeners = new Set<() => void>()

/** Add or replace an indicator defined at run time; every chart showing it runs it again. */
export function defineIndicator(definition: IndicatorDef): void {
  extras.set(definition.id, definition)
  for (const listener of [...extraListeners]) listener()
}

/** A run-time indicator by id, if one is defined. */
export function definedIndicator(id: string): IndicatorDef | undefined {
  return extras.get(id)
}

/** Look up an indicator definition by id (e.g. "rsi"): a run-time one, the user's edit, else the original. */
export function getIndicator(id: string): IndicatorDef | undefined {
  return extras.get(id) ?? registry.get(id)
}

/** Every built-in as it currently runs for this user, in menu order. */
export function listIndicators(): IndicatorDef[] {
  return registry.list()
}

/** Fires when any definition may have changed: an edit saved or reverted, or a declare pass finished. */
export function onIndicatorDefinitionsChange(listener: () => void): () => void {
  const off = registry.onChange(listener)
  extraListeners.add(listener)
  return () => {
    off()
    extraListeners.delete(listener)
  }
}
