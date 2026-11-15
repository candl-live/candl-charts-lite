import { describe, expect, it } from 'vitest'
import { elliottLabelBelowScreen } from './drawing-layer'
import { ELLIOTT_POINT_COUNT, waveLabelsFor } from './types'
import type { ElliottWaveDrawing } from './types'

// Regression coverage for the label-placement rule established from
// screenshots of the usual layout (see project memory / commit history):
// peaks always label above their vertex, troughs always below — outside the
// angle formed by the two connecting segments, never tucked into the
// "V"/"^" between them — with one exception: the first labelled point
// (index 1) flips to the crowded/inside side when the next point fails to
// retrace correctly away from it.
//
// The rule is kind-agnostic (pure function of `points[].price` + index), so
// one matrix covers every Elliott tool: impulse, corrective, triangle,
// double combo, triple combo.

type P = { price: number }

function zigzagUptrend(count: number): P[] {
  // 0 low, 1 high, 2 low (correct retracement), 3 high, 4 low, 5 high, ...
  const prices = [10, 20, 15, 25, 18, 28]
  return Array.from({ length: count }, (_, i) => ({ price: prices[i] }))
}

function zigzagDowntrend(count: number): P[] {
  const prices = [28, 18, 25, 15, 20, 10]
  return Array.from({ length: count }, (_, i) => ({ price: prices[i] }))
}

function wrongRetraceUptrend(count: number): P[] {
  // point 1 is a peak (20); point 2 should drop below it but instead keeps
  // rising (25) — an abnormally-placed wave 2.
  const prices = [10, 20, 25, 15, 22, 12]
  return Array.from({ length: count }, (_, i) => ({ price: prices[i] }))
}

function wrongRetraceDowntrend(count: number): P[] {
  // point 1 is a trough (18); point 2 should rise above it but instead
  // keeps falling (15).
  const prices = [28, 18, 15, 25, 17, 27]
  return Array.from({ length: count }, (_, i) => ({ price: prices[i] }))
}

const KINDS: ElliottWaveDrawing['kind'][] = [
  'elliott-impulse',
  'elliott-corrective',
  'elliott-triangle',
  'elliott-double-combo',
  'elliott-triple-combo',
]

describe('elliottLabelBelowScreen', () => {
  for (const kind of KINDS) {
    const count = ELLIOTT_POINT_COUNT[kind]

    describe(kind, () => {
      it(`has ${count} points and a label per point after 0`, () => {
        const labels = waveLabelsFor(kind, 'arabic')
        expect(labels.length).toBeGreaterThanOrEqual(count - 1)
      })

      it('uptrend, normal zigzag: peaks (odd index) label above, troughs (even index, incl. point 0) label below', () => {
        const points = zigzagUptrend(count)
        for (let index = 0; index < count; index += 1) {
          const expectedBelow = index % 2 === 0 // even index -> trough -> below
          expect(elliottLabelBelowScreen(points, index)).toBe(expectedBelow)
        }
      })

      it('downtrend, normal zigzag: troughs (odd index) label below, peaks (even index, incl. point 0) label above', () => {
        const points = zigzagDowntrend(count)
        for (let index = 0; index < count; index += 1) {
          const expectedBelow = index % 2 !== 0 // odd index -> trough -> below
          expect(elliottLabelBelowScreen(points, index)).toBe(expectedBelow)
        }
      })

      it('point 0 (hover-revealed) sits outside the vertex too: below in an uptrend, above in a downtrend', () => {
        expect(elliottLabelBelowScreen(zigzagUptrend(count), 0)).toBe(true)
        expect(elliottLabelBelowScreen(zigzagDowntrend(count), 0)).toBe(false)
      })

      it('uptrend, wrong first retracement: point 1 (peak) flips to below (crowded/inside)', () => {
        const points = wrongRetraceUptrend(count)
        expect(elliottLabelBelowScreen(points, 1)).toBe(true)
        // Later points are unaffected by the point-1 exception.
        for (let index = 2; index < count; index += 1) {
          const expectedBelow = index % 2 === 0
          expect(elliottLabelBelowScreen(points, index)).toBe(expectedBelow)
        }
      })

      it('downtrend, wrong first retracement: point 1 (trough) flips to above (crowded/inside)', () => {
        const points = wrongRetraceDowntrend(count)
        expect(elliottLabelBelowScreen(points, 1)).toBe(false)
        for (let index = 2; index < count; index += 1) {
          const expectedBelow = index % 2 !== 0
          expect(elliottLabelBelowScreen(points, index)).toBe(expectedBelow)
        }
      })

      it('point 1 with no point 2 yet (mid-placement) uses the plain alternation rule, no flip', () => {
        const points = zigzagUptrend(count).slice(0, 2)
        // Uptrend, index 1 is odd -> peak -> above (belowScreen=false).
        expect(elliottLabelBelowScreen(points, 1)).toBe(false)
      })
    })
  }

  it('is symmetric: swapping every price sign (uptrend <-> downtrend) flips every label side', () => {
    for (const kind of KINDS) {
      const count = ELLIOTT_POINT_COUNT[kind]
      const up = zigzagUptrend(count)
      const down = up.map((p) => ({ price: -p.price }))
      for (let index = 1; index < count; index += 1) {
        expect(elliottLabelBelowScreen(down, index)).toBe(!elliottLabelBelowScreen(up, index))
      }
    }
  })
})
