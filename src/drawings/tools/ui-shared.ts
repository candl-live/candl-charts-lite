import type { DrawingLayer } from '../drawing-layer'
import type { Drawing, DrawingLineStyle } from '../types'

/** What a tool's settings panel needs from the drawing UI around it. */
export interface DrawingUiHost {
  drawingLayer: DrawingLayer
  /** Tears the panel's listeners down with the rest of the UI. */
  signal: AbortSignal
  /** The selected drawing, as the UI last saw it. */
  selected(): Drawing | null
  /**
   * Runs a layer update without the re-render a selection change triggers,
   * then refreshes the UI's view of the selection. For edits made from a
   * control the user is still holding (a slider, a number spinner): a
   * re-render would tear that control out from under the pointer.
   */
  quietly(update: () => void): void
}

export const LINE_STYLES: DrawingLineStyle[] = ['solid', 'dashed', 'dotted']

export function titleCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}
