import { describe, expect, it } from 'vitest'
import { TOOL_KEYS, toolForKey, toolKeyHint } from './tool-keys'

// the usual tool keys. No two tools share one, and none
// takes a key the chart already uses with Alt.

describe('the tool keys', () => {
  it('each key picks one tool', () => {
    const keys = TOOL_KEYS.map((entry) => `${entry.shift ? 'Shift+' : ''}${entry.code}`)
    expect(new Set(keys).size).toBe(keys.length)
    expect(new Set(TOOL_KEYS.map((entry) => entry.tool)).size).toBe(TOOL_KEYS.length)
  })

  it('none takes the chart’s other Alt keys: reset (R), invert/log/percent (I L P), alert (A), data window (D), watchlist (W)', () => {
    const taken = ['KeyR', 'KeyI', 'KeyL', 'KeyP', 'KeyA', 'KeyD', 'KeyW']
    expect(TOOL_KEYS.filter((entry) => !entry.shift && taken.includes(entry.code))).toEqual([])
    expect(toolForKey('KeyR', false)).toBeNull()
    expect(toolForKey('KeyR', true)).toBe('rectangle')
  })

  it('reads the keys the usual layout gives them, written for the keyboard in front of you', () => {
    expect(['KeyT', 'KeyH', 'KeyJ', 'KeyV', 'KeyC', 'KeyF'].map((code) => toolForKey(code, false)))
      .toEqual(['trend-line', 'horizontal-line', 'horizontal-ray', 'vertical-line', 'cross-line', 'fibonacci-retracement'])
    expect([toolKeyHint('trend-line', true), toolKeyHint('rectangle', true), toolKeyHint('rectangle', false)]).toEqual(['⌥T', '⌥⇧R', 'Alt+Shift+R'])
    expect(toolKeyHint('brush')).toBeUndefined()
  })
})
