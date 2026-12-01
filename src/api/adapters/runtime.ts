// The adapters' chunk, for one chart: the data loader that hands each request to the provider the
// symbol names (symbol.provider), one loader per provider made once; the session watch; and what
// the chart says when there is nothing to load (no market picked, or a provider that needs a login).
import { onLocaleChange, words } from '../../core/locale'
import type { ChartChrome } from '../chrome'
import { setEmpty, type EmptyView } from '../empty-state'
import type { DataLoader, DataLoaderGetBarsParams, DataLoaderSubscribeBarParams, DataLoaderUnsubscribeBarParams, SymbolInfo } from '../types'
import { ProviderExpiry } from './expiry'
import { contextFor, needsLogin, providerOf, searchOn } from './registry'
import type { ProviderAdapter } from './types'

/** The words in English (setLocale replaces any of them). */
export const ENGLISH = {
  adapterPick: 'Pick a market',
  adapterPickHint: 'Search the markets of {providers}.',
  adapterSearch: 'Search markets',
  adapterLogin: 'Log in to {provider}',
  adapterLoginHint: '{provider} needs a login before it gives the bars of {ticker}.',
  adapterLoginButton: 'Log in',
  adapterFailed: '{provider} couldn’t load {ticker}',
  adapterUnknown: 'No provider for {ticker}',
  adapterUnknownHint: 'The provider {provider} is not among the adapters given to this chart.',
}

const said = (): typeof ENGLISH => ({ ...ENGLISH, ...(words() as Partial<typeof ENGLISH>) })
const fill = (text: string, values: Record<string, string>): string => text.replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole)

export interface AdapterRuntime {
  loader: DataLoader
  expiry: ProviderExpiry
  /** Set by the top bar: open the symbol search, or the key picker. */
  openSearch: (() => void) | null
  openKey: (() => void) | null
  /** Show what the chart says again (its buttons follow openSearch and openKey). */
  refresh(): void
}

const made = new WeakMap<ChartChrome, AdapterRuntime>()

/** The symbol with its provider's id for it: looked up by ticker (resolve) when only the provider was given. */
async function withId(provider: ProviderAdapter, symbol: SymbolInfo): Promise<SymbolInfo> {
  if (symbol.nativeId !== undefined && symbol.nativeId !== null && symbol.nativeId !== '') return symbol
  if (typeof provider.resolve !== 'function') return { ...symbol, nativeId: symbol.ticker }
  const found = await provider.resolve(symbol.ticker, contextFor(provider.id))
  if (!found) throw new Error(`[candl-charts] ${provider.name} has no market ${symbol.ticker}`)
  return { ...symbol, nativeId: String(found.id), ...(found.segment ? { segment: found.segment } : {}), ...(found.type ? { instrumentType: found.type } : {}) }
}

export function runtimeOf(chrome: ChartChrome): AdapterRuntime {
  const existing = made.get(chrome)
  if (existing) return existing
  const loaders = new Map<string, DataLoader>()
  const resolved = new Map<string, Promise<SymbolInfo>>()
  let view: (() => EmptyView) | null = null
  const show = (next: (() => EmptyView) | null): void => {
    view = next
    if (!chrome.host.disposed()) setEmpty(chrome.host.host, chrome.host.theme(), next && next())
  }
  const loaderOf = (provider: ProviderAdapter): DataLoader => {
    let loader = loaders.get(provider.id)
    if (!loader) loaders.set(provider.id, loader = provider.loader(contextFor(provider.id)))
    return loader
  }
  const symbolFor = (provider: ProviderAdapter, symbol: SymbolInfo): Promise<SymbolInfo> => {
    const at = `${provider.id} ${symbol.ticker} ${String(symbol.nativeId ?? '')}`
    let found = resolved.get(at)
    if (!found) {
      found = withId(provider, symbol)
      resolved.set(at, found)
      found.catch(() => resolved.delete(at))
    }
    return found
  }
  const runtime: AdapterRuntime = {
    openSearch: null,
    openKey: null,
    refresh: () => show(view),
    expiry: new ProviderExpiry(chrome),
    loader: {
      async getBars(params: DataLoaderGetBarsParams) {
        const provider = providerOf(chrome.options, params.symbol.provider)
        if (!provider) {
          const named = typeof params.symbol.provider === 'string' && params.symbol.provider !== ''
          if (params.type === 'init') {
            show(() => named
              ? { title: fill(said().adapterUnknown, { ticker: params.symbol.ticker }), text: fill(said().adapterUnknownHint, { provider: String(params.symbol.provider) }) }
              : pickView())
          }
          params.callback([], false)
          return
        }
        try {
          const symbol = await symbolFor(provider, params.symbol)
          await loaderOf(provider).getBars({
            ...params, symbol,
            callback: (bars, more) => {
              if (params.type === 'init' && view) show(null)
              params.callback(bars, more)
            },
          })
        } catch (error) {
          if (!needsLogin(error)) {
            // What the adapter said, as it said it (its words): the chart tries again as its loading options say.
            if (params.type === 'init') {
              const text = error instanceof Error ? error.message.replace(/^\[[^\]]+\]\s*/, '') : String(error)
              show(() => ({ title: fill(said().adapterFailed, { provider: provider.name, ticker: params.symbol.ticker }), text }))
            }
            throw error
          }
          // No session: the chart asks for a login instead of trying again.
          if (params.type === 'init') {
            show(() => ({
              title: fill(said().adapterLogin, { provider: provider.name }),
              text: fill(said().adapterLoginHint, { provider: provider.name, ticker: params.symbol.ticker }),
              ...(runtime.openKey ? { action: { label: said().adapterLoginButton, run: () => runtime.openKey?.() } } : {}),
            }))
          }
          params.callback([], false)
        }
      },
      subscribeBar(params: DataLoaderSubscribeBarParams) {
        const provider = providerOf(chrome.options, params.symbol.provider)
        if (!provider) return
        void symbolFor(provider, params.symbol).then((symbol) => loaderOf(provider).subscribeBar?.({ ...params, symbol }), () => undefined)
      },
      unsubscribeBar(params: DataLoaderUnsubscribeBarParams) {
        const provider = providerOf(chrome.options, params.symbol.provider)
        if (!provider) return
        void symbolFor(provider, params.symbol).then((symbol) => loaderOf(provider).unsubscribeBar?.({ ...params, symbol }), () => undefined)
      },
    },
  }
  const pickView = (): EmptyView => ({
    title: said().adapterPick,
    text: fill(said().adapterPickHint, { providers: [...new Set(chrome.options.adapters?.flatMap((adapter) => adapter.providers.map((entry) => entry.name)) ?? [])].join(', ') }),
    ...(runtime.openSearch && searchOn(chrome.options) ? { action: { label: said().adapterSearch, run: () => runtime.openSearch?.() } } : {}),
  })
  // A chart with no market yet: it says to pick one.
  setTimeout(() => {
    if (!chrome.host.disposed() && !chrome.host.chart.getSymbol()) show(pickView)
  }, 0)
  const offs = [
    onLocaleChange(() => show(view)),
    // A login for the provider the chart waits on: its bars load now.
    chrome.host.events.on('apiProviderKeyChange', (key) => {
      const symbol = chrome.host.chart.getSymbol()
      if (view && key && symbol && key.provider === symbol.provider) {
        show(null)
        chrome.host.chart.reload()
      }
    }),
    chrome.host.events.on('apiProviderKeyExpired', ({ provider }) => {
      if (chrome.host.chart.getSymbol()?.provider === provider) chrome.host.chart.reload()
    }),
  ]
  chrome.host.chart.onDestroy(() => {
    runtime.expiry.destroy()
    for (const off of offs) off()
    made.delete(chrome)
  })
  made.set(chrome, runtime)
  return runtime
}
