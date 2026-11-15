import type { IndicatorPlacement } from './types'

// Ids and shapes of the user's own scripts. Its own module so the indicator
// layer can tell them apart without loading the script engine.

export const CUSTOM_INDICATOR_PREFIX = 'custom:'

export interface CustomIndicatorScript {
  id: string
  name: string
  placement: IndicatorPlacement
  source: string
  updatedAt: number
}

export interface CustomIndicatorStatus {
  scriptId: string
  state: 'idle' | 'running' | 'ready' | 'error'
  message: string
  outputCount?: number
  /** Where an error is in the script: the editor marks the line, and the message puts the cursor there. 1-based. */
  line?: number
  column?: number
}

export function customIndicatorId(scriptId: string): string {
  return `${CUSTOM_INDICATOR_PREFIX}${scriptId}`
}

export function customScriptId(indicatorId: string): string | null {
  return indicatorId.startsWith(CUSTOM_INDICATOR_PREFIX)
    ? indicatorId.slice(CUSTOM_INDICATOR_PREFIX.length)
    : null
}
