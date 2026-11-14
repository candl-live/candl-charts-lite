import { describe, expect, it } from 'vitest'
import { INDICATORS } from './index'
import { byPopularity, MOST_USED } from './popularity'

describe('Built-ins order', () => {
  it('ranks only real built-ins, each once', () => {
    const ids = new Set(INDICATORS.map((definition) => definition.id))
    expect(MOST_USED.filter((id) => !ids.has(id))).toEqual([])
    expect(new Set(MOST_USED).size).toBe(MOST_USED.length)
  })

  it('puts the most used first, then the rest by name', () => {
    const ordered = byPopularity(INDICATORS)
    expect(ordered.slice(0, MOST_USED.length).map((definition) => definition.id)).toEqual(MOST_USED)
    const rest = ordered.slice(MOST_USED.length).map((definition) => definition.label)
    expect(rest).toEqual([...rest].sort((a, b) => a.localeCompare(b)))
    expect(ordered).toHaveLength(INDICATORS.length)
  })
})
