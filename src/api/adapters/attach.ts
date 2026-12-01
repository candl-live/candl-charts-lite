// A chart given adapters: their code (the providers, the bars router, the session watch) is its own
// chunk, fetched at once. The chart's data loader is set now, so a page's own setDataLoader called
// after init still wins; it hands each request on once the chunk is there.
import type { ChartChrome } from '../chrome'
import type { DataLoader } from '../types'

export function attachAdapters(chrome: ChartChrome): void {
  const ready = chrome.part('adapters', () => import('./runtime')).then((module) => (module && !chrome.host.disposed() ? module.runtimeOf(chrome) : null))
  const loader: DataLoader = {
    getBars: async (params) => {
      const runtime = await ready
      if (!runtime) throw new Error('[candl-charts] the adapters could not be loaded')
      return runtime.loader.getBars(params)
    },
    subscribeBar: (params) => void ready.then((runtime) => runtime?.loader.subscribeBar?.(params)),
    unsubscribeBar: (params) => void ready.then((runtime) => runtime?.loader.unsubscribeBar?.(params)),
  }
  chrome.host.chart.setDataLoader(loader)
}
