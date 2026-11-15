/**
 * The usual tool keys: Alt with a letter picks a common
 * drawing tool. They match the key itself, not the letter it types (Option+T
 * types † on a Mac). A tool placed by one press (the horizontal and vertical
 * lines, the horizontal ray, the cross line) goes down at the pointer at once;
 * the others are picked, to place with clicks.
 */
import { IS_MAC, altHint } from '../core/key-hints'
import type { DrawingKind } from './types'

export interface ToolKey {
  /** KeyboardEvent.code. */
  code: string
  /** With Shift as well as Alt. */
  shift: boolean
  tool: DrawingKind
}

export const TOOL_KEYS: readonly ToolKey[] = [
  { code: 'KeyT', shift: false, tool: 'trend-line' },
  { code: 'KeyH', shift: false, tool: 'horizontal-line' },
  { code: 'KeyJ', shift: false, tool: 'horizontal-ray' },
  { code: 'KeyV', shift: false, tool: 'vertical-line' },
  { code: 'KeyC', shift: false, tool: 'cross-line' },
  { code: 'KeyF', shift: false, tool: 'fibonacci-retracement' },
  // Alt+R alone resets the chart's view.
  { code: 'KeyR', shift: true, tool: 'rectangle' },
]

/** The tool Alt (and `shift`) with the key `code` picks, if any. */
export function toolForKey(code: string, shift: boolean): DrawingKind | null {
  return TOOL_KEYS.find((entry) => entry.code === code && entry.shift === shift)?.tool ?? null
}

/** A tool's key as the keyboard writes it ("⌥T", "Alt+Shift+R"), if it has
 *  one and there's a keyboard (none on a touch screen). */
export function toolKeyHint(tool: string, mac = IS_MAC): string | undefined {
  const entry = TOOL_KEYS.find((candidate) => candidate.tool === tool)
  if (!entry || altHint(entry.code.slice(3)) === undefined) return undefined
  const letter = entry.code.slice(3)
  if (mac) return `⌥${entry.shift ? '⇧' : ''}${letter}`
  return `Alt+${entry.shift ? 'Shift+' : ''}${letter}`
}
