import { describe, expect, it } from 'vitest'
import type { ChartIndicator } from '../chart'
import { cancelChanges, colourChange, colourRows, inputChange, inputRows, keyLabel, openedWith, parseNumber, resetChange, type InputSpec } from './indicator-settings-model'

const rsi = (changes: Partial<ChartIndicator> = {}): ChartIndicator => ({ id: 'rsi-1', name: 'RSI', params: { period: 14, source: 0 }, pane: 'separate', visible: true, ...changes })
const SPECS: InputSpec[] = [
  { key: 'period', label: 'RSI Length', default: 14, min: 1, step: 1 },
  { key: 'source', label: 'Source', default: 0, options: [{ label: 'Close', value: 0 }, { label: 'Open', value: 1 }] },
]

describe('the indicator settings: the dialog from the indicator', () => {
  it('lists the script\'s inputs with the values the indicator has, labels and limits from the script', () => {
    expect(inputRows(rsi({ params: { period: 21, source: 1 } }), SPECS)).toEqual([
      { key: 'period', label: 'RSI Length', value: 21, min: 1, step: 1 },
      { key: 'source', label: 'Source', value: 1, options: SPECS[1].options },
    ])
  })

  it('before the script is in, lists its inputs by key', () => {
    expect(inputRows(rsi(), null)).toEqual([{ key: 'period', label: 'Period', value: 14 }, { key: 'source', label: 'Source', value: 0 }])
    expect(keyLabel('maLength')).toBe('Ma length')
  })

  it('lists each line once, in the colour set with updateIndicator, else the one it drew; no swatch for bar colouring', () => {
    const lines = [{ name: 'RSI', color: '#7e57c2' }, { name: 'RSI-based MA', color: '#f7c600' }, { name: 'bars', color: '#000', style: 'barcolor' }, { name: 'RSI', color: '#fff' }]
    expect(colourRows(lines, rsi({ colors: { 'RSI-based MA': '#ff0000' } }), 'RSI')).toEqual([
      { line: 'RSI', title: 'RSI', colour: '#7e57c2' },
      { line: 'RSI-based MA', title: 'RSI-based MA', colour: '#ff0000' },
    ])
  })
})

describe('the indicator settings: the dialog\'s changes as calls', () => {
  const rows = inputRows(rsi(), SPECS)

  it('a typed number is an updateIndicator change, kept to the input\'s limits and whole steps', () => {
    expect(inputChange(rows[0], '21')).toEqual({ params: { period: 21 } })
    expect(inputChange(rows[0], '7,6')).toEqual({ params: { period: 8 } })
    expect(inputChange(rows[0], '-3')).toEqual({ params: { period: 1 } })
  })

  it('no change for what isn\'t a number, isn\'t a choice, or is the value already', () => {
    expect(inputChange(rows[0], 'abc')).toBeNull()
    expect(inputChange(rows[0], '14')).toBeNull()
    expect(inputChange(rows[1], 5)).toBeNull()
    expect(inputChange(rows[1], 1)).toEqual({ params: { source: 1 } })
    expect(parseNumber('')).toBeNull()
  })

  it('a colour is a change of that line, by name', () => {
    expect(colourChange('RSI', '#2962ff')).toEqual({ colors: { RSI: '#2962ff' } })
  })

  it('Cancel puts back the inputs, the colours and the visibility it opened with, and nothing else', () => {
    const opened = openedWith(rsi(), [{ line: 'RSI', title: 'RSI', colour: '#7e57c2' }])
    expect(cancelChanges(opened, rsi())).toEqual({ update: null, visible: null })
    const now = rsi({ params: { period: 30, source: 0 }, visible: false, colors: { RSI: '#00ff00' } })
    expect(cancelChanges(opened, now)).toEqual({ update: { params: { period: 14 }, colors: { RSI: '#7e57c2' } }, visible: true })
  })

  it('Reset settings sets every input back to the script\'s default', () => {
    expect(resetChange(inputRows(rsi({ params: { period: 30, source: 1 } }), SPECS), SPECS)).toEqual({ params: { period: 14, source: 0 } })
    expect(resetChange(rows, SPECS)).toBeNull()
    expect(resetChange(rows, null)).toBeNull()
  })
})
