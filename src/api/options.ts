import { DEFAULT_CROSSHAIR, DEFAULT_LEGEND, type CrosshairParts, type LegendParts } from '../surface/layers/crosshair-layer'

export type { CrosshairParts, LegendParts }

/** The legend at the top left: `true`/`false` for all of it, or each part on its own. */
export type LegendOptions = boolean | Partial<LegendParts>
/** The crosshair: `true`/`false` for all of it, or each part on its own. */
export type CrosshairOptions = boolean | Partial<CrosshairParts>

/** `current` with `given` applied: a boolean is `show`; unknown keys and values that aren't booleans are left out, with a warning. */
export function mergeParts<T extends { show: boolean }>(current: T, given: boolean | Partial<T> | undefined, defaults: Readonly<T>, what: string): T {
  if (given === undefined) return current
  if (typeof given === 'boolean') return { ...current, show: given }
  if (typeof given !== 'object' || given === null) {
    console.warn(`[candl-charts] ${what} takes true, false or an object of switches`)
    return current
  }
  const next = { ...current }
  for (const [key, value] of Object.entries(given)) {
    if (!(key in defaults)) console.warn(`[candl-charts] ${what} has no "${key}"; it has: ${Object.keys(defaults).join(', ')}`)
    else if (typeof value !== 'boolean') console.warn(`[candl-charts] ${what}.${key} must be true or false`)
    else (next as Record<string, boolean>)[key] = value
  }
  return next
}

export { DEFAULT_CROSSHAIR, DEFAULT_LEGEND }
