import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { INDICATOR_DEFAULTS_KEY, loadIndicatorDefaults, saveIndicatorDefaults } from './defaults'
import { INSTANCE_PALETTE, newCopy, newInstance } from './instances'
import type { IndicatorDef } from './types'
import { browserStore, memoryStore, setStorage } from '../core/storage'

// an indicator's Defaults ▸ Save as default, and new copies starting from it.

let storage: Map<string, string>

beforeEach(() => {
  storage = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
  })
  setStorage(browserStore())
})

afterEach(() => {
  vi.unstubAllGlobals()
  setStorage(memoryStore())
})

const rsi = {
  id: 'rsi', label: 'Relative Strength Index', shortLabel: 'RSI', placement: 'pane',
  params: [{ key: 'length', label: 'Length', default: 14 }, { key: 'source', label: 'Source', default: 3 }],
  compute: () => [],
} as unknown as IndicatorDef

describe('Save as default', () => {
  it('keeps the inputs and the look, and reads them back', () => {
    saveIndicatorDefaults('rsi', { params: { length: 21 }, styles: { 'plot:rsi': { color: '#ff0000' } }, precision: 2, legendInputs: false })
    expect(loadIndicatorDefaults('rsi')).toEqual({ params: { length: 21 }, styles: { 'plot:rsi': { color: '#ff0000' } }, precision: 2, legendInputs: false })
    expect(loadIndicatorDefaults('sma')).toBeNull()
  })

  it('reads back only what is valid', () => {
    storage.set(INDICATOR_DEFAULTS_KEY, JSON.stringify({ rsi: { params: { length: 21, source: 'close' }, styles: { 'plot:rsi': { color: 'not a colour' } }, precision: 99 } }))
    expect(loadIndicatorDefaults('rsi')).toEqual({ params: { length: 21 } })
    storage.set(INDICATOR_DEFAULTS_KEY, 'not json')
    expect(loadIndicatorDefaults('rsi')).toBeNull()
  })
})

describe('a new copy', () => {
  it('starts with the script\'s inputs and look when nothing is saved', () => {
    const copy = newInstance(rsi, [])
    expect(copy).toMatchObject({ id: 'rsi', params: { length: 14, source: 3 } })
    expect(copy.styles).toBeUndefined()
    expect(copy.color).toBeUndefined()
  })

  it('starts with the saved defaults: the inputs the indicator has, and the look', () => {
    saveIndicatorDefaults('rsi', { params: { length: 21, gone: 5 }, styles: { 'plot:rsi': { color: '#ff0000' } }, scaleLabels: false })
    const copy = newInstance(rsi, [])
    expect(copy.params).toEqual({ length: 21, source: 3 })
    expect(copy.styles).toEqual({ 'plot:rsi': { color: '#ff0000' } })
    expect(copy.scaleLabels).toBe(false)
  })

  it('a second copy still takes the palette\'s next colour', () => {
    const first = newInstance(rsi, [])
    expect(newInstance(rsi, [first]).color).toBe(INSTANCE_PALETTE[0])
  })

  it('a script of your own takes every saved input (it declares them as it runs)', () => {
    saveIndicatorDefaults('custom:abc', { params: { fast: 5, slow: 30 } })
    expect(newCopy('custom:abc', {}, []).params).toEqual({ fast: 5, slow: 30 })
  })
})
