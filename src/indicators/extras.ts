import type { IndicatorDef } from './types'

// Indicators a host defines at run time (createCustomIndicator), by id. Kept
// apart from the built-in scripts: a chart with only its own indicators never
// loads the scripts, the script engine or its workers.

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

/** Fires when a run-time indicator is defined or redefined. */
export function onDefinedIndicatorsChange(listener: () => void): () => void {
  extraListeners.add(listener)
  return () => {
    extraListeners.delete(listener)
  }
}
