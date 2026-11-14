import { describe, expect, it } from 'vitest'
import {
  COLLAPSED_PANE_HEIGHT,
  DEFAULT_PANE_HEIGHT,
  MAIN,
  MIN_PANE_HEIGHT,
  applySequence,
  dividersOf,
  layoutPanes,
  mainMinimum,
  moveToSide,
  paneHeightsToSave,
  savedCollapsedPanes,
  savedPaneHeights,
  placeInSequence,
  regionsOf,
  resizeAt,
  sequenceOf,
  stepInSequence,
  type LayoutPane,
} from './pane-layout'

// How a chart's height is shared between indicator panes (above or below the
// price chart) and the price chart, how dragging a line between two of them
// resizes only those two, and how panes are reordered across the price chart.

const below = (id: string): LayoutPane => ({ id, side: 'below' })
const above = (id: string): LayoutPane => ({ id, side: 'above' })
const none = new Map<string, number>()
const shape = (layout: ReturnType<typeof layoutPanes>) => regionsOf(layout).map((region) => `${region.id}:${Math.round(region.top)}+${Math.round(region.height)}`)

describe('laying out the chart', () => {
  it('with no panes the price chart has it all', () => {
    expect(layoutPanes(800, [], none)).toEqual({ mainTop: 0, mainHeight: 800, slots: [] })
  })

  it('stacks panes below the price chart at their own heights', () => {
    expect(shape(layoutPanes(800, [below('rsi'), below('macd')], new Map([['macd', 200]])))).toEqual(['main:0+480', 'rsi:480+120', 'macd:600+200'])
  })

  it('stacks panes above the price chart, which moves down', () => {
    const layout = layoutPanes(800, [below('macd'), above('rsi')], none)
    expect(shape(layout)).toEqual(['rsi:0+120', 'main:120+560', 'macd:680+120'])
    expect(layout.mainTop).toBe(120)
  })

  it('scales the panes down for the layout when they would squeeze the price chart below its minimum', () => {
    const heights = new Map([['a', 400], ['b', 400]])
    const layout = layoutPanes(800, [below('a'), below('b')], heights)
    expect(layout.mainHeight).toBe(mainMinimum(800))
    expect(layout.slots.map((slot) => slot.height)).toEqual([290, 290])
    // The saved heights aren't touched.
    expect(heights.get('a')).toBe(400)
  })

  it('a maximized price chart hides the panes; a maximized pane takes everything', () => {
    expect(layoutPanes(800, [below('rsi')], none, MAIN)).toEqual({ mainTop: 0, mainHeight: 800, slots: [] })
    expect(layoutPanes(800, [below('rsi'), above('macd')], none, 'macd')).toEqual({ mainTop: 0, mainHeight: 0, slots: [{ id: 'macd', side: 'above', top: 0, height: 800 }] })
    expect(regionsOf(layoutPanes(800, [below('rsi')], none, 'rsi'))).toEqual([])
  })

  it('never lays a pane out below the least pane height', () => {
    expect(layoutPanes(800, [below('a')], new Map([['a', 5]])).slots[0].height).toBe(MIN_PANE_HEIGHT)
  })
})

describe('dragging a line between two regions', () => {
  const layout = layoutPanes(800, [below('rsi'), below('macd')], none)

  it('under the price chart: only the first pane changes; the price chart takes the difference', () => {
    expect(dividersOf(layout).map((line) => `${line.upper.id}|${line.lower.id}@${line.y}`)).toEqual(['main|rsi@560', 'rsi|macd@680'])
    expect(resizeAt(layout, 800, 0, 600)).toEqual({ rsi: 80, macd: DEFAULT_PANE_HEIGHT })
    expect(resizeAt(layout, 800, 0, 500)).toEqual({ rsi: 180, macd: DEFAULT_PANE_HEIGHT })
  })

  it('between two panes: just those two share their height; the price chart stays', () => {
    expect(resizeAt(layout, 800, 1, 720)).toEqual({ rsi: 160, macd: 80 })
    // Neither goes below the least pane height.
    expect(resizeAt(layout, 800, 1, 790)).toEqual({ rsi: 200, macd: MIN_PANE_HEIGHT })
  })

  it('a pane above the price chart grows down into it', () => {
    const top = layoutPanes(800, [above('rsi'), below('macd')], none)
    expect(dividersOf(top)[0]).toMatchObject({ y: 120, upper: { id: 'rsi' }, lower: { id: MAIN } })
    expect(resizeAt(top, 800, 0, 200)).toEqual({ rsi: 200, macd: DEFAULT_PANE_HEIGHT })
  })

  it('the price chart never gives up more than down to its minimum', () => {
    const heights = resizeAt(layout, 800, 0, 0)
    const after = layoutPanes(800, [below('rsi'), below('macd')], new Map(Object.entries(heights ?? {})))
    expect(after.mainHeight).toBeCloseTo(mainMinimum(800))
    expect(after.slots[1].height).toBe(DEFAULT_PANE_HEIGHT)
  })
})

describe('the panes’ order, across the price chart', () => {
  const panes = [above('a'), below('b'), below('c')]

  it('reads top to bottom with the price chart in its place', () => {
    expect(sequenceOf(panes)).toEqual(['a', MAIN, 'b', 'c'])
  })

  it('a step up or down passes a pane or the price chart', () => {
    expect(stepInSequence(['a', MAIN, 'b', 'c'], 'b', -1)).toEqual(['a', 'b', MAIN, 'c'])
    expect(stepInSequence(['a', MAIN, 'b', 'c'], 'a', 1)).toEqual([MAIN, 'a', 'b', 'c'])
    expect(stepInSequence(['a', MAIN, 'b', 'c'], 'a', -1)).toBeNull()
  })

  it('moves to just before or after another pane, or to a side of the price chart', () => {
    expect(placeInSequence(['a', MAIN, 'b', 'c'], 'c', 'a', 'before')).toEqual(['c', 'a', MAIN, 'b'])
    expect(moveToSide(['a', MAIN, 'b', 'c'], 'c', 'above')).toEqual(['a', 'c', MAIN, 'b'])
    expect(moveToSide(['a', MAIN, 'b', 'c'], 'a', 'below')).toEqual([MAIN, 'a', 'b', 'c'])
    expect(moveToSide(['a', MAIN, 'b'], 'b', 'below')).toBeNull()
  })

  it('rewrites the indicator list: panes fill the panes’ places in order, overlays stay put', () => {
    const instances = [
      { uid: 'sma', pane: false },
      { uid: 'b', pane: true },
      { uid: 'ema', pane: false },
      { uid: 'a', pane: true, paneSide: 'above' as const },
      { uid: 'c', pane: true },
    ]
    const next = applySequence(instances, ['c', MAIN, 'a', 'b'], (instance) => instance.pane)
    expect(next.map((instance) => `${instance.uid}${instance.paneSide === 'above' ? '^' : ''}`)).toEqual(['sma', 'c^', 'ema', 'a', 'b'])
  })
})

describe('saved pane sizes', () => {
  it('reads heights as they’re saved now', () => {
    expect(savedPaneHeights({ v: 2, heights: { rsi: 150, macd: 90, bad: 'x' } })).toEqual({ rsi: 150, macd: 90 })
  })

  it('converts an earlier save (one height for all the panes, and each one’s share) to the same heights', () => {
    expect(savedPaneHeights({ zone: 300, heights: { rsi: 2, macd: 1 } })).toEqual({ rsi: 200, macd: 100 })
    // No height saved: the default share of 120 each.
    expect(savedPaneHeights({ zone: null, heights: { rsi: 1, macd: 1 } })).toEqual({ rsi: 120, macd: 120 })
    expect(savedPaneHeights(null)).toEqual({})
  })

  it('saves heights with the format they’re read back in', () => {
    expect(savedPaneHeights(paneHeightsToSave({ rsi: 140 }))).toEqual({ rsi: 140 })
  })

  it('keeps which panes are collapsed beside their heights', () => {
    const saved = paneHeightsToSave({ rsi: 140 }, ['rsi'])
    expect(savedPaneHeights(saved)).toEqual({ rsi: 140 })
    expect(savedCollapsedPanes(saved)).toEqual(['rsi'])
    expect(paneHeightsToSave({ rsi: 140 })).toEqual({ v: 2, heights: { rsi: 140 } })
    expect(savedCollapsedPanes({ v: 2, heights: {} })).toEqual([])
    expect(savedCollapsedPanes({ v: 2, collapsed: ['a', 3] })).toEqual(['a'])
  })
})

describe('a collapsed pane', () => {
  it('is a strip for its legend; the price chart takes the rest, and its own height is kept', () => {
    const heights = new Map([['rsi', 200]])
    expect(shape(layoutPanes(800, [below('rsi'), below('macd')], heights, null, new Set(['rsi'])))).toEqual([
      `main:0+${800 - COLLAPSED_PANE_HEIGHT - DEFAULT_PANE_HEIGHT}`,
      `rsi:${800 - COLLAPSED_PANE_HEIGHT - DEFAULT_PANE_HEIGHT}+${COLLAPSED_PANE_HEIGHT}`,
      `macd:${800 - DEFAULT_PANE_HEIGHT}+${DEFAULT_PANE_HEIGHT}`,
    ])
    expect(layoutPanes(800, [below('rsi')], heights, null, new Set()).slots[0].height).toBe(200)
  })

  it('fills the chart when it is maximized', () => {
    expect(layoutPanes(800, [below('rsi')], none, 'rsi', new Set(['rsi'])).slots[0].height).toBe(800)
  })
})
