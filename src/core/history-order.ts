// Undo and redo span two histories: the drawings' (one per instrument, in
// the drawing layer) and indicator removals (per chart, on the chart). Every step
// takes a number from this one counter, so Cmd+Z takes back the latest step of
// either kind and Cmd+Shift+Z puts back the one taken back last.

let counter = 0
let lastNew = 0

/** A step just made: anything taken back before it can't be put back any more. */
export function newStep(): number {
  counter += 1
  lastNew = counter
  return counter
}

/** A step taken back, or put back again: its new place in the order. */
export function movedStep(): number {
  counter += 1
  return counter
}

/** Whether a step taken back at `undoneAt` can still be put back: no step has been made since. */
export function stillRedoable(undoneAt: number): boolean {
  return undoneAt > lastNew
}
