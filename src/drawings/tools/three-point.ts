import type { Drawing } from '../types'
import type { DraftBehaviour } from './types'

/**
 * Placement for the three-point shapes (triangle, rotated rectangle, arc,
 * curve): a→b first, by a drag or two presses, then a press for the third
 * point, which follows the pointer meanwhile (the 'third' stage). Like the
 * Fibonacci extension, minus its retracement check: any third point will do.
 */
export function threePointDraft<D extends Drawing>(): DraftBehaviour<D> {
  return {
    initialStage: 'second',
    press(draft, stage, context) {
      if (stage === 'second') return { stage: context.hasSize(draft) ? 'third' : stage, commit: false }
      return { stage, commit: stage === 'third' }
    },
    release(draft, stage, moved, context) {
      if (stage === 'second' && moved && context.hasSize(draft)) return 'third'
      return stage
    },
  }
}
