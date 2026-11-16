import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LoadWatch } from './load-watch'
import type { DataLoader, DataLoaderGetBarsParams } from './types'

const params = (type: DataLoaderGetBarsParams['type'], callback: DataLoaderGetBarsParams['callback'] = () => undefined): DataLoaderGetBarsParams =>
  ({ type, timestamp: null, symbol: { ticker: 'X' }, period: { span: 1, type: 'day' }, callback })
const bar = { timestamp: 1, open: 1, high: 1, low: 1, close: 1 }

function make() {
  const host = { loaded: vi.fn(), subscribeFailed: vi.fn(), retry: vi.fn() }
  return { host, watch: new LoadWatch(host) }
}

describe('a watched data loader', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('hands the bars on first, then says they loaded', () => {
    const { host, watch } = make()
    const order: string[] = []
    host.loaded.mockImplementation(() => order.push('loaded'))
    const loader: DataLoader = { getBars: ({ callback }) => callback([bar, bar], true) }
    watch.wrap(loader).getBars(params('init', () => order.push('feed')))
    expect(order).toEqual(['feed', 'loaded'])
    expect(host.loaded).toHaveBeenCalledWith('init', 2)
  })

  it('passes on what getBars returns or throws, untouched', async () => {
    const { watch } = make()
    const boom = new Error('boom')
    expect(() => watch.wrap({ getBars: () => { throw boom } }).getBars(params('init'))).toThrow(boom)
    await expect(watch.wrap({ getBars: () => Promise.reject(boom) }).getBars(params('backward'))).rejects.toBe(boom)
  })

  it('after a failed page, asks again once the wait is over, and waits longer each time', () => {
    const { host, watch } = make()
    watch.pageFailed()
    vi.advanceTimersByTime(1_000)
    expect(host.retry).not.toHaveBeenCalled()
    vi.advanceTimersByTime(100)
    expect(host.retry).toHaveBeenCalledTimes(1)
    watch.pageFailed()
    vi.advanceTimersByTime(1_100)
    expect(host.retry).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1_000)
    expect(host.retry).toHaveBeenCalledTimes(2)
    for (let failure = 0; failure < 10; failure += 1) watch.pageFailed()
    vi.advanceTimersByTime(30_100)
    expect(host.retry).toHaveBeenCalledTimes(3)
  })

  it('a page that arrives, a change of symbol, or dispose ends the wait', () => {
    const { host, watch } = make()
    const watched = watch.wrap({ getBars: ({ callback }) => callback([bar]) })
    watch.pageFailed()
    watched.getBars(params('forward'))
    watch.pageFailed()
    watch.reset()
    watch.pageFailed()
    watch.dispose()
    watch.pageFailed()
    vi.advanceTimersByTime(60_000)
    expect(host.retry).not.toHaveBeenCalled()
  })

  it('says nothing of an answer that comes after the chart moved on, and counts only the first', () => {
    const { host, watch } = make()
    let answer: DataLoaderGetBarsParams['callback'] = () => undefined
    const late = watch.wrap({ getBars: ({ callback }) => { answer = callback } })
    late.getBars(params('init'))
    watch.reset()
    answer([bar])
    expect(host.loaded).not.toHaveBeenCalled()
    watch.wrap({ getBars: ({ callback }) => { callback([bar]); callback([bar, bar]) } }).getBars(params('init'))
    expect(host.loaded).toHaveBeenCalledTimes(1)
  })

  it('passes the live subscription through, with the loader as this, and reports one that throws', () => {
    const { host, watch } = make()
    const boom = new Error('socket')
    const loader = {
      getBars: () => undefined,
      seen: [] as string[],
      subscribeBar(): void { this.seen.push('sub'); throw boom },
      unsubscribeBar(): void { this.seen.push('unsub') },
    }
    const watched = watch.wrap(loader)
    expect(() => watched.subscribeBar?.({ symbol: { ticker: 'X' }, period: { span: 1, type: 'day' }, callback: () => undefined })).toThrow(boom)
    watched.unsubscribeBar?.({ symbol: { ticker: 'X' }, period: { span: 1, type: 'day' } })
    expect(loader.seen).toEqual(['sub', 'unsub'])
    expect(host.subscribeFailed).toHaveBeenCalledWith(boom)
    expect(watch.wrap({ getBars: () => undefined }).subscribeBar).toBeUndefined()
  })
})
