import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChartState } from '../api/state'
import {
  addDesktop, blankDesktop, canRemove, cleanName, DEFAULT_DESKTOP_ID, DesktopError, loadLocal, MAX_DESKTOPS, MAX_NAME, readWorkspaceState, removeDesktop,
  renameDesktop, saveLocal, STORAGE_KEY, uniqueName, type WorkspaceState,
} from './state'
import { DEFAULT_SYNC } from './sync'

const chart = (ticker: string): ChartState => ({
  version: 1, symbol: { ticker }, period: { span: 1, type: 'day' }, theme: 'dark', styles: {} as ChartState['styles'], legend: {} as ChartState['legend'],
  crosshair: {} as ChartState['crosshair'], indicators: [{ name: 'RSI', params: { period: 14 }, pane: 'separate', visible: true }], drawings: [], visibleRange: null,
})

const two = (): WorkspaceState => ({
  version: 1,
  active: DEFAULT_DESKTOP_ID,
  desktops: [
    { ...blankDesktop(DEFAULT_DESKTOP_ID, 'Default', chart('AAA')), layout: '2h', charts: [chart('AAA'), chart('BBB')] },
    { ...blankDesktop('abc123', 'Crypto', chart('BTC')), sync: { ...DEFAULT_SYNC, symbol: true } },
  ],
})

describe('saving and reading desktops', () => {
  it('reads back what it saves, unchanged', () => {
    const state = two()
    expect(readWorkspaceState(JSON.parse(JSON.stringify(state)))).toEqual(state)
  })

  it('checks each part: a bad layout, sync, sizes or chart falls back, a duplicate or bad id is dropped', () => {
    const read = readWorkspaceState({
      version: 1,
      active: 'nope',
      desktops: [
        { id: 'default', name: '  My   desk ', layout: 'nine', sync: { symbol: 'yes', time: true }, sizes: { cols: [1, -2], rows: [1] }, active: -3, maximized: 'no', charts: [chart('AAA'), { version: 2 }, 'x'] },
        { id: 'default', name: 'Twin' },
        { id: 'BAD ID', name: 'Bad' },
        { id: 'ok1', name: 'x'.repeat(100), sizes: { cols: [2, 1], rows: [1] } },
      ],
    })
    expect(read.active).toBe('default')
    expect(read.desktops.map((desktop) => desktop.id)).toEqual(['default', 'ok1'])
    const [first, second] = read.desktops
    expect(first).toMatchObject({ name: 'My desk', layout: '1', sync: { ...DEFAULT_SYNC, time: true }, sizes: null, active: 0, maximized: false })
    expect(first!.charts).toHaveLength(1)
    expect(second!.name).toHaveLength(MAX_NAME)
    expect(second!.sizes).toEqual({ cols: [2, 1], rows: [1] })
  })

  it('takes an older shape: a list of desktops, or one chart\'s getState, which becomes a desktop with that chart', () => {
    const list = readWorkspaceState([{ id: 'default', name: 'Default', layout: '2v', charts: [chart('AAA')] }])
    expect(list).toMatchObject({ version: 1, active: 'default', desktops: [{ layout: '2v' }] })
    const single = readWorkspaceState(chart('ETH'))
    expect(single.desktops).toHaveLength(1)
    expect(single.desktops[0]).toMatchObject({ id: 'default', name: 'Default', layout: '1' })
    expect(single.desktops[0]!.charts[0]!.symbol).toEqual({ ticker: 'ETH' })
  })

  it('refuses what is not a workspace, one with no desktops, and one from a later version', () => {
    expect(() => readWorkspaceState('hello')).toThrow(TypeError)
    expect(() => readWorkspaceState({ version: 1, desktops: [] })).toThrow(/at least one desktop/)
    expect(() => readWorkspaceState({ version: 2, desktops: [{ id: 'default' }] })).toThrow(/version 2/)
  })

  it('a first desktop without an id becomes Default', () => {
    expect(readWorkspaceState({ desktops: [{ name: 'Mine' }] }).desktops[0]!.id).toBe(DEFAULT_DESKTOP_ID)
  })
})

describe('making, renaming and deleting desktops', () => {
  it('a new desktop gets a fresh id and keeps its own copy of the charts', () => {
    const state = two()
    const next = addDesktop(state, 'Stocks', state.desktops[0]!)
    const made = next.desktops[2]!
    expect(made.name).toBe('Stocks')
    expect(made.id).toMatch(/^[a-z0-9]{12}$/)
    expect(made.layout).toBe('2h')
    made.charts[0]!.indicators.length = 0
    expect(state.desktops[0]!.charts[0]!.indicators).toHaveLength(1)
  })

  it('names: folded and cut, a taken one refused (letter case aside), suggestions numbered', () => {
    const state = two()
    expect(cleanName('  a   b  ', 'x')).toBe('a b')
    expect(cleanName('   ', 'x')).toBe('x')
    expect(() => addDesktop(state, 'crypto', state.desktops[0]!)).toThrow(DesktopError)
    expect(uniqueName(state, 'Crypto')).toBe('Crypto 2')
    expect(uniqueName(state, 'Crypto', 'abc123')).toBe('Crypto')
    expect(uniqueName(state, 'Fresh')).toBe('Fresh')
  })

  it('renames, refusing a name another desktop has', () => {
    const state = two()
    expect(renameDesktop(state, 'abc123', 'Coins').desktops[1]!.name).toBe('Coins')
    expect(renameDesktop(state, 'abc123', 'CRYPTO').desktops[1]!.name).toBe('CRYPTO')
    expect(() => renameDesktop(state, 'abc123', 'default')).toThrow(expect.objectContaining({ code: 'taken' }))
    expect(() => renameDesktop(state, 'zzz', 'x')).toThrow(expect.objectContaining({ code: 'missing' }))
  })

  it('deletes any desktop but Default and the last; the one shown moves to the one before', () => {
    const state = { ...two(), active: 'abc123' }
    expect(canRemove(state, DEFAULT_DESKTOP_ID)).toBe(false)
    expect(canRemove(state, 'abc123')).toBe(true)
    expect(() => removeDesktop(state, DEFAULT_DESKTOP_ID)).toThrow(expect.objectContaining({ code: 'locked' }))
    const after = removeDesktop(state, 'abc123')
    expect(after.desktops.map((desktop) => desktop.id)).toEqual(['default'])
    expect(after.active).toBe('default')
    const lone = readWorkspaceState({ desktops: [{ id: 'solo1', name: 'Solo' }] })
    expect(canRemove(lone, 'solo1')).toBe(false)
  })

  it('holds at most 50 desktops', () => {
    let state = two()
    for (let n = state.desktops.length; n < MAX_DESKTOPS; n += 1) state = addDesktop(state, `D${n}`, state.desktops[0]!)
    expect(() => addDesktop(state, 'One more', state.desktops[0]!)).toThrow(expect.objectContaining({ code: 'max' }))
  })
})

describe('the browser\'s storage', () => {
  const kept = new Map<string, string>()
  const stub = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) }
  afterEach(() => {
    kept.clear()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('keeps the state under candl-charts.workspace.v1 and reads it back', () => {
    vi.stubGlobal('localStorage', stub)
    expect(STORAGE_KEY).toBe('candl-charts.workspace.v1')
    expect(saveLocal(STORAGE_KEY, two())).toBe(true)
    expect(loadLocal(STORAGE_KEY)).toEqual(two())
  })

  it('starts afresh, with a warning, from something unreadable or from a later version', () => {
    vi.stubGlobal('localStorage', stub)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    kept.set(STORAGE_KEY, '{not json')
    expect(loadLocal(STORAGE_KEY)).toBeNull()
    kept.set(STORAGE_KEY, JSON.stringify({ ...two(), version: 9 }))
    expect(loadLocal(STORAGE_KEY)).toBeNull()
    expect(warn).toHaveBeenCalledTimes(2)
  })

  it('says false when the browser refuses, and null when there is no storage', () => {
    vi.stubGlobal('localStorage', { ...stub, setItem: () => { throw new Error('full') } })
    expect(saveLocal(STORAGE_KEY, two())).toBe(false)
    vi.stubGlobal('localStorage', undefined)
    expect(loadLocal(STORAGE_KEY)).toBeNull()
    expect(saveLocal(STORAGE_KEY, two())).toBe(false)
  })
})
