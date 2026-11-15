import { describe, expect, it } from 'vitest'
import { isPersistedDrawing } from './drawing-layer'
import { createDefaultFibonacciLevels } from './fibonacci'

// a colour that comes in from storage, or an
// uploaded template is a colour or it is refused; none reaches the page.
const PAYLOAD_A = '#f00" data-pwn="1'
const PAYLOAD_B = '#f00"><img src=x onerror=window.__xss=1>'

const trend = (lineColor: unknown) => ({
  id: 't1', kind: 'trend-line', a: { time: 0, price: 100 }, b: { time: 60_000, price: 110 },
  lineColor, lineOpacity: 1, lineWidth: 1, lineStyle: 'solid', locked: false,
})
const fib = (fillColor: unknown, levelColor: unknown = '#2962ff') => ({
  ...trend('#2962ff'), id: 'f1', kind: 'fibonacci-retracement', fillColor, fillOpacity: 0.12, multicolor: true,
  levels: createDefaultFibonacciLevels().map((level, index) => (index === 0 ? { ...level, color: levelColor } : level)),
})

describe('stored drawings take only colours ( T1, T2, T9)', () => {
  it('a saved drawing keeps loading with a real colour', () => {
    expect(isPersistedDrawing(trend('#2962ff'))).toBe(true)
    expect(isPersistedDrawing(trend('rgba(41, 98, 255, 0.5)'))).toBe(true)
    expect(isPersistedDrawing(fib('hsl(275 90% 52%)'))).toBe(true)
  })

  it('a line, fill or level colour that is not a colour is refused, from storage', () => {
    expect(isPersistedDrawing(trend(PAYLOAD_A))).toBe(false)
    expect(isPersistedDrawing(trend(PAYLOAD_B))).toBe(false)
    expect(isPersistedDrawing(fib(PAYLOAD_B))).toBe(false)
    expect(isPersistedDrawing(fib('#2962ff', PAYLOAD_B))).toBe(false)
  })
})

