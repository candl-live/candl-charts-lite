import { describe, expect, it } from 'vitest'
import { movedStep, newStep, stillRedoable } from './history-order'

// One order over the drawings' undo history and indicator removals.

describe('the undo order', () => {
  it('numbers steps in the order they happen, whichever history they belong to', () => {
    const drawing = newStep()
    const indicator = newStep()
    expect(indicator).toBeGreaterThan(drawing)
    // Taken back, then put back: each move takes a later place.
    const undone = movedStep()
    expect(undone).toBeGreaterThan(indicator)
    expect(movedStep()).toBeGreaterThan(undone)
  })

  it('lets a step taken back be put back until a new step is made', () => {
    newStep()
    const undone = movedStep()
    expect(stillRedoable(undone)).toBe(true)
    // Taking back or putting back something else keeps it redoable…
    movedStep()
    expect(stillRedoable(undone)).toBe(true)
    // …a new step anywhere doesn't.
    newStep()
    expect(stillRedoable(undone)).toBe(false)
  })
})
