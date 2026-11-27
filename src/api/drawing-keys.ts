import type { DrawingLayer } from '../drawings/drawing-layer'
import type { KeyHost } from './chart-keys'

/** A key pressed while the chart has focus, once the drawing tools are there: undo, redo, Enter, Escape, Delete. */
export function drawingKeys(event: KeyboardEvent, drawings: DrawingLayer, host: KeyHost): void {
  const key = event.key.toLowerCase()
  const mod = (event.metaKey || event.ctrlKey) && !event.altKey
  if (mod && key === 'z' && !event.shiftKey) {
    event.preventDefault()
    host.undo()
  } else if (mod && ((key === 'z' && event.shiftKey) || key === 'y')) {
    event.preventDefault()
    host.redo()
  } else if (event.key === 'Enter') {
    if (drawings.finishDraft()) event.preventDefault()
  } else if (event.key === 'Escape') {
    if (drawings.isDrafting()) drawings.cancelDraft()
    else if (host.tool() !== null) host.clearTool()
    else if (!drawings.cancelGesture()) drawings.selectIds([])
  } else if ((event.key === 'Delete' || event.key === 'Backspace') && drawings.getSelected()) {
    event.preventDefault()
    drawings.deleteSelected()
  }
}
