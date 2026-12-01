import type { BarData, DataLoadType } from './types'

/** What went wrong, and where: loading bars ('init', 'backward', 'forward'), the live subscription, or fetching a part of the library ('chunk'). */
export interface ChartErrorEvent {
  phase: 'init' | 'backward' | 'forward' | 'subscribe' | 'chunk'
  /** What was thrown or rejected. */
  error: unknown
  /** For 'chunk': which part failed to load. */
  chunk?: 'drawings' | 'indicators' | 'topBar' | 'logo' | 'bottomBar' | 'rightBar' | 'indicatorMenu' | 'menus' | 'selectionBar' | 'dialogs' | 'providerPicker' | 'providerExpiry' | 'adapters' | 'symbolSearch' | 'rowButtons' | 'scripts' | 'scriptEditor'
}

/** The time window the chart shows, in epoch milliseconds (it can reach past the loaded bars). */
export interface VisibleRange {
  from: number
  to: number
}

/** Where the pointer is on the chart. */
export interface ChartPointerEvent {
  /** CSS pixels from the chart's top left corner. */
  x: number
  y: number
  /** The time under the pointer, in epoch milliseconds; null before any bars loaded. */
  time: number | null
  /** The price under the pointer; null outside the price chart (over an indicator pane or an axis). */
  price: number | null
  /** The bar under the pointer, or null where there is none. */
  bar: BarData | null
}

/** Bars arrived from the data loader and are on the chart. */
export interface DataLoadedEvent {
  type: DataLoadType
  /** How many bars the loader handed over in this answer. */
  count: number
  /** How many bars the chart holds now. */
  total: number
}

/** The chart started or stopped waiting on the data loader. */
export interface LoadingEvent {
  type: DataLoadType
  /** true when the loader was asked; false once it answered, failed or ran out of time. */
  loading: boolean
}

/** An indicator was added, removed, changed or shown or hidden: by a call, a button on the chart or the indicator menu. */
export interface IndicatorChangeEvent {
  type: 'add' | 'remove' | 'update' | 'visibility'
  /** The indicator's id, as createIndicator returned it. */
  id: string
  /** The name it was added by, e.g. 'RSI'. */
  name: string
}

/** Every event a chart sends, and what its handler is given. */
export interface ChartEventMap {
  /** A load, the live subscription or a part of the library failed. */
  error: ChartErrorEvent
  /** The visible time window moved: a scroll, a zoom, new bars, or setVisibleRange. */
  visibleRangeChange: VisibleRange
  /** The pointer moved over the chart; null when it left. */
  crosshairMove: ChartPointerEvent | null
  /** A click (or tap) on the chart. */
  click: ChartPointerEvent
  /** Bars arrived from the data loader. */
  dataLoaded: DataLoadedEvent
  /** The chart asked the data loader for bars, or stopped waiting on it. */
  loading: LoadingEvent
  /** An indicator was added, removed, changed, or shown or hidden. */
  indicatorChange: IndicatorChangeEvent
  /** The API_PROVIDER_KEY picker saved a key or removed it: the key now, or null. */
  apiProviderKeyChange: import('./ui-options').ApiProviderKey | null
  /** A provider's session ended (its expiresAt passed, or its adapter said the provider refused it): the session was cleared. */
  apiProviderKeyExpired: import('./ui-options').ApiProviderKeyExpiredEvent
  /** The symbol search switched the chart to a market: the symbol set, and the provider's instrument it came from. */
  symbolChange: import('./adapters/types').SymbolChangeEvent
}

export type ChartEventName = keyof ChartEventMap
export type ChartEventHandler<Name extends ChartEventName> = (event: ChartEventMap[Name]) => void

const NAMES: readonly ChartEventName[] = ['error', 'visibleRangeChange', 'crosshairMove', 'click', 'dataLoaded', 'loading', 'indicatorChange', 'apiProviderKeyChange', 'apiProviderKeyExpired', 'symbolChange']

/** Handlers by event name. A handler that throws is reported and doesn't stop the others, or the chart. */
export class ChartEvents {
  private readonly handlers = new Map<ChartEventName, Set<(event: never) => void>>()
  /** Told when an event gets its first handler or loses its last. */
  onWatched: ((name: ChartEventName, watched: boolean) => void) | null = null

  on<Name extends ChartEventName>(name: Name, handler: ChartEventHandler<Name>): () => void {
    if (!NAMES.includes(name)) throw new TypeError(`on: no event is called "${String(name)}"; they are: ${NAMES.join(', ')}`)
    if (typeof handler !== 'function') throw new TypeError('on needs a function to call')
    let set = this.handlers.get(name)
    if (!set) {
      set = new Set()
      this.handlers.set(name, set)
    }
    const first = set.size === 0
    set.add(handler as (event: never) => void)
    if (first) this.onWatched?.(name, true)
    let on = true
    return () => {
      if (!on) return
      on = false
      const current = this.handlers.get(name)
      if (!current?.delete(handler as (event: never) => void)) return
      if (current.size === 0) this.onWatched?.(name, false)
    }
  }

  has(name: ChartEventName): boolean {
    return (this.handlers.get(name)?.size ?? 0) > 0
  }

  emit<Name extends ChartEventName>(name: Name, event: ChartEventMap[Name]): void {
    const set = this.handlers.get(name)
    if (!set) return
    for (const handler of [...set]) {
      try {
        ;(handler as (event: ChartEventMap[Name]) => void)(event)
      } catch (error) {
        console.error(`[candl-charts] a "${name}" handler threw`, error)
      }
    }
  }

  clear(): void {
    this.handlers.clear()
    this.onWatched = null
  }
}
