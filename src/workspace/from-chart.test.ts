import { describe, expect, it } from 'vitest'
import { withWorkspaceItems } from '../api/top-bar/items'
import { DEFAULT_TOP_BAR_ITEMS } from '../api/top-bar-options'
import type { ChartState } from '../api/state'
import { firstState } from './from-chart'
import type { WorkspaceState } from './state'

// A chart of its own turned into a workspace: the buttons its top bar gets, and the desktops the workspace starts with.

const chart = (ticker: string): ChartState => ({ version: 1, symbol: { ticker }, period: { span: 1, type: 'hour' } } as unknown as ChartState)

describe('a chart of its own\'s top bar', () => {
  it('gets the layout button before the picture and the desktops button before full screen, as a workspace has them', () => {
    expect(withWorkspaceItems(DEFAULT_TOP_BAR_ITEMS)).toEqual(['symbol', 'apiProviderKey', 'periods', 'chartType', 'indicators', 'spacer', 'layout', 'screenshot', 'desktops', 'fullscreen'])
  })

  it('keeps them where the items place them, and puts them at the end without a picture or full screen', () => {
    expect(withWorkspaceItems(['desktops', 'symbol', 'layout'])).toEqual(['desktops', 'symbol', 'layout'])
    expect(withWorkspaceItems(['symbol'])).toEqual(['symbol', 'layout', 'desktops'])
  })
})

describe('the desktops a chart turned into a workspace starts with', () => {
  it('with none kept: one Default desktop, the chart as chart 1, on one chart and the sync asked for', () => {
    const state = firstState(null, chart('AAA'), false, 'Default', { crosshair: true })
    expect(state.active).toBe('default')
    expect(state.desktops).toHaveLength(1)
    expect(state.desktops[0]).toMatchObject({ id: 'default', name: 'Default', layout: '1', active: 0, charts: [chart('AAA')] })
    expect(state.desktops[0]!.sync.crosshair).toBe(true)
  })

  it('with desktops kept: the chart replaces chart 1 of the one shown, made active; the others are as they were', () => {
    const kept = {
      version: 1, active: 'b',
      desktops: [
        { id: 'default', name: 'Default', layout: '2h', active: 1, charts: [chart('X'), chart('Y')] },
        { id: 'b', name: 'Stocks', layout: '4', active: 3, charts: [chart('P'), chart('Q'), chart('R'), chart('S')] },
      ],
    } as unknown as WorkspaceState
    const state = firstState(kept, chart('AAA'), false, 'Default')
    expect(state.desktops[0]).toBe(kept.desktops[0])
    expect(state.desktops[1]).toMatchObject({ layout: '4', active: 0, charts: [chart('AAA'), chart('Q'), chart('R'), chart('S')] })
  })

  it('restoring (the container kept a workspace from before): the kept desktops as they are', () => {
    const kept = { version: 1, active: 'default', desktops: [{ id: 'default', name: 'Mine', layout: '2h', active: 1, charts: [chart('X'), chart('Y')] }] } as unknown as WorkspaceState
    expect(firstState(kept, chart('AAA'), true, 'Default')).toBe(kept)
  })
})
