import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LoadWatch } from './load-watch'
import type { DataLoaderGetBarsParams } from './types'

const params = (type: DataLoaderGetBarsParams['type'], callback: DataLoaderGetBarsParams['callback'] = () => undefined): DataLoaderGetBarsParams =>
  ({ type, timestamp: null, symbol: { ticker: 'X' }, period: { span: 1, type: 'day' }, callback })

function make() {
  const host = { subscribeFailed: vi.fn(), retry: vi.fn() }
  return { host, watch: new LoadWatch(host) }
}

describe('a watched data loader', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('passes on what getBars returns or throws, untouched', async () => {
    const { watch } = make()
    const boom = new Error('boom')
    expect(() => watch.wrap({ getBars: () => { throw boom } }).getBars(params('init'))).toThrow(boom)
    await expect(watch.wrap({ getBars: () => Promise.reject(boom) }).getBars(params('backward'))).rejects.toBe(boom)
  })

  it('after a failed page, asks again once the wait is over, and waits longer each time', () => {
    const { host, watch } = make()
    watch.failed()
    vi.advanceTimersByTime(1_000)
    expect(host.retry).not.toHaveBeenCalled()
    vi.advanceTimersByTime(100)
    expect(host.retry).toHaveBeenCalledTimes(1)
    watch.failed()
    vi.advanceTimersByTime(1_100)
    expect(host.retry).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1_000)
    expect(host.retry).toHaveBeenCalledTimes(2)
    for (let failure = 0; failure < 10; failure += 1) watch.failed()
    vi.advanceTimersByTime(30_100)
    expect(host.retry).toHaveBeenCalledTimes(3)
  })

  it('a load that answers, a change of symbol, or dispose ends the wait', () => {
    const { host, watch } = make()
    watch.failed()
    watch.succeeded()
    watch.failed()
    watch.reset()
    watch.failed()
    watch.dispose()
    watch.failed()
    vi.advanceTimersByTime(60_000)
    expect(host.retry).not.toHaveBeenCalled()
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
