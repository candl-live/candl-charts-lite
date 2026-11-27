import type { DrawingLayer } from '../drawings/drawing-layer'

/** What the keys act on. */
export interface KeyHost {
  drawings(): DrawingLayer | null
  undo(): void
  redo(): void
  /** The armed drawing tool, or null. */
  tool(): string | null
  clearTool(): void
}

/** The keys' work once the drawing tools are there (drawing-keys.ts, in their chunk). */
export type DrawingKeys = (event: KeyboardEvent, drawings: DrawingLayer, host: KeyHost) => void

/**
 * Keys while the chart has focus: Escape, Delete, Enter, undo and redo. The
 * container is made focusable for it. Until the drawing tools have loaded only
 * Escape does anything (it puts back a tool armed meanwhile); `keys` gives their
 * handler once they have. Returns what puts the container back as it was.
 */
export function listenForKeys(container: HTMLElement, host: KeyHost, keys: () => DrawingKeys | null): () => void {
  const madeFocusable = !container.hasAttribute('tabindex')
  if (madeFocusable) container.tabIndex = 0
  const focus = (): void => container.focus({ preventScroll: true })
  const onKey = (event: KeyboardEvent): void => {
    const target = event.target as Element | null
    if (target && target !== container && target.closest('input, textarea, select, [contenteditable]')) return
    const drawings = host.drawings()
    const handle = keys()
    if (drawings && handle) handle(event, drawings, host)
    else if (event.key === 'Escape' && host.tool() !== null) host.clearTool()
  }
  container.addEventListener('pointerdown', focus)
  container.addEventListener('keydown', onKey)
  return () => {
    container.removeEventListener('pointerdown', focus)
    container.removeEventListener('keydown', onKey)
    if (madeFocusable) container.removeAttribute('tabindex')
  }
}
