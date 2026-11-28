import { describe, expect, it } from 'vitest'
import { indicatorSource } from '../../indicators/indicator-layer/legend'
import type { IndicatorDef } from '../../indicators/types'
import { ROW, ROW_BUTTONS, legendRowView, rowButtons, rowButtonsWidth, type IndicatorLegendRow } from './legend-row'

const row = (over: Partial<IndicatorLegendRow> = {}): IndicatorLegendRow => ({
  id: 'a', color: '#ef6c00', label: 'SMA 9', values: '59,757.46', hidden: false, source: true, ...over,
})

describe('an indicator\'s legend row', () => {
  it('has a dash in the indicator\'s colour, its name and inputs, and its value', () => {
    expect(legendRowView(row(), true)).toEqual({ dash: '#ef6c00', label: 'SMA 9', values: '59,757.46', failed: false, alpha: 1, inPane: false })
  })

  it('has one dash for several lines, their values side by side', () => {
    const view = legendRowView(row({ color: '#ab47bc', label: 'BB 20 SMA 2', values: '82,845.79  89,310.32  76,381.25' }), true)
    expect(view.dash).toBe('#ab47bc')
    expect(view.values).toBe('82,845.79 89,310.32 76,381.25')
  })

  it('leaves the values out when the legend shows none', () => {
    expect(legendRowView(row(), false).values).toBe('')
  })

  it('is faint while the indicator is hidden, and in its pane when it has one', () => {
    expect(legendRowView(row({ hidden: true }), true).alpha).toBe(ROW.hiddenAlpha)
    expect(legendRowView(row({ paneTop: 300 }), true).inPane).toBe(true)
  })

  it('shows a failed script\'s message as failed', () => {
    expect(legendRowView(row({ values: 'Script error', failed: true }), true).failed).toBe(true)
  })
})

describe('a row\'s buttons', () => {
  it('are eye, gear, { } and × by default, in that order', () => {
    expect(ROW_BUTTONS).toEqual(['visibility', 'settings', 'source', 'remove'])
    expect(rowButtons(ROW_BUTTONS, { source: true })).toEqual(['visibility', 'settings', 'source', 'remove'])
  })

  it('leave { } out where there is no code to show', () => {
    expect(rowButtons(ROW_BUTTONS, { source: false })).toEqual(['visibility', 'settings', 'remove'])
  })

  it('keep the order and the buttons given, your own among them', () => {
    const own = { title: 'Mine' }
    expect(rowButtons(['remove', own, 'source'], { source: true })).toEqual(['remove', own, 'source'])
    expect(rowButtons(['remove', own, 'source'], { source: false })).toEqual(['remove', own])
  })

  it('take candl.live\'s room: 20 px each, 1 px apart; 28 px and 6 px apart on a touch screen', () => {
    expect(rowButtonsWidth(0, false)).toBe(0)
    expect(rowButtonsWidth(4, false)).toBe(ROW.gap + 4 * 20 + 3)
    expect(rowButtonsWidth(4, true)).toBe(ROW.gap + 4 + 4 * 28 + 3 * 6)
  })
})

describe('an indicator\'s code for { }', () => {
  const def = (over: Partial<IndicatorDef>): IndicatorDef => ({ id: 'x', label: 'X', shortLabel: 'X', placement: 'overlay', params: [], compute: () => [], ...over })

  it('is its script, or the function a custom indicator was made from; none for neither', () => {
    expect(indicatorSource(def({ script: { source: '//@version 1\nplot(close)', hash: 'h' } }))).toBe('//@version 1\nplot(close)')
    expect(indicatorSource(def({ source: '(bars) => bars.map((bar) => bar.close)' }))).toBe('(bars) => bars.map((bar) => bar.close)')
    expect(indicatorSource(def({}))).toBeNull()
    expect(indicatorSource(undefined)).toBeNull()
  })
})
