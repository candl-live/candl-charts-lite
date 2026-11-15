import { describe, expect, it } from 'vitest'
import { typedFibonacciValue } from './fibonacci-ui'

describe('typedFibonacciValue', () => {
  it('treats an emptied level box as no entry, not 0', () => {
    expect(typedFibonacciValue('')).toBeNull()
    expect(typedFibonacciValue('   ')).toBeNull()
    expect(typedFibonacciValue('abc')).toBeNull()
  })

  it('reads typed numbers, including a real 0', () => {
    expect(typedFibonacciValue('0')).toBe(0)
    expect(typedFibonacciValue('110')).toBe(110)
    expect(typedFibonacciValue('1.618')).toBe(1.618)
    expect(typedFibonacciValue('-27.2')).toBe(-27.2)
  })
})
