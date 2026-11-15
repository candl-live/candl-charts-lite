import { describe, expect, it } from 'vitest'
import type { FibonacciRetracementDrawing } from '../types'
import { fibonacciGeometry, fibonacciRetracementTool } from './fibonacci-retracement'
import { frame, newBase } from './test-support'

const surface = frame()
const T = 1_790_769_600_000

/** A retracement drawn from a low of 100 up to a high of 200. */
function drawn(extra: Partial<FibonacciRetracementDrawing> = {}): FibonacciRetracementDrawing {
  const drawing = fibonacciRetracementTool.create(newBase(), { time: T, price: 100 }, { intervalMs: 3_600_000, frame: surface, x: 0 })
  drawing.b = { time: T + 10 * 3_600_000, price: 200 }
  return { ...drawing, ...extra }
}

const priceAt = (drawing: FibonacciRetracementDrawing, value: number) =>
  fibonacciGeometry(drawing, surface).levels.find((level) => level.value === value)?.price

describe('Fibonacci retracement: which end is 0%', () => {
  it('a new one puts 0% at the second point and measures back from it', () => {
    const drawing = drawn()
    expect(drawing.zeroAtEnd).toBe(true)
    expect(priceAt(drawing, 0)).toBe(200)
    expect(priceAt(drawing, 100)).toBe(100)
    expect(priceAt(drawing, 61.8)).toBeCloseTo(138.2, 6)
  })

  it('one drawn before keeps 0% at its first point', () => {
    const legacy = drawn()
    delete legacy.zeroAtEnd
    expect(priceAt(legacy, 0)).toBe(100)
    expect(priceAt(legacy, 61.8)).toBeCloseTo(161.8, 6)
  })
})
