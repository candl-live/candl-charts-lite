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

/**
 * Keys while the chart has focus: Escape, Delete, Enter, undo and redo. The
 * container is made focusable for it. Returns what puts the container back as
 * it was.
 */
export function listenForKeys(container: HTMLElement, host: KeyHost): () => void {
  const madeFocusable = !container.hasAttribute('tabindex')
  if (madeFocusable) container.tabIndex = 0
  const focus = (): void => container.focus({ preventScroll: true })
  const onKey = (event: KeyboardEvent): void => {
    const target = event.target as Element | null
    if (target && target !== container && target.closest('input, textarea, select, [contenteditable]')) return
    const drawings = host.drawings()
    const key = event.key.toLowerCase()
    const mod = (event.metaKey || event.ctrlKey) && !event.altKey
    if (mod && key === 'z' && !event.shiftKey) {
      event.preventDefault()
      host.undo()
    } else if (mod && ((key === 'z' && event.shiftKey) || key === 'y')) {
      event.preventDefault()
      host.redo()
    } else if (event.key === 'Enter') {
      if (drawings?.finishDraft()) event.preventDefault()
    } else if (event.key === 'Escape') {
      if (drawings?.isDrafting()) drawings.cancelDraft()
      else if (host.tool() !== null) host.clearTool()
      else if (drawings && !drawings.cancelGesture()) drawings.selectIds([])
    } else if ((event.key === 'Delete' || event.key === 'Backspace') && drawings?.getSelected()) {
      event.preventDefault()
      drawings.deleteSelected()
    }
  }
  container.addEventListener('pointerdown', focus)
  container.addEventListener('keydown', onKey)
  return () => {
    container.removeEventListener('pointerdown', focus)
    container.removeEventListener('keydown', onKey)
    if (madeFocusable) container.removeAttribute('tabindex')
  }
}
