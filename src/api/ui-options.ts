// The options of the parts that open on demand: the right-click menus, the bar over a selection,
// the API_PROVIDER_KEY picker. Their code is in chunks fetched when first used (src/api/ui/).

/** The right-click menus' ids, as `exclude` takes them (see docs/context-menus.md). */
export type ContextMenuItem =
  | 'resetView' | 'copyPrice' | 'paste' | 'lockCursor' | 'objectTree' | 'removeDrawings' | 'removeIndicators' | 'settings'
  | 'auto' | 'lockRatio' | 'mainOnly' | 'invert' | 'regular' | 'percent' | 'indexed' | 'log' | 'labels' | 'lines' | 'moreSettings'
  | 'visualOrder' | 'intervals' | 'clone' | 'copy' | 'lock' | 'hide' | 'delete' | 'drawingSettings'
  | 'moveTo' | 'visibility' | 'indicatorSettings' | 'remove'

/** The right-click menus: `false` for none, or which of them (each default true) and items to leave out. */
export interface ContextMenuOptions {
  /** The chart's own menu: on its background and on an indicator pane's. */
  chart?: boolean
  /** The price axis's menu: auto, the scale's mode, its labels and lines. */
  priceAxis?: boolean
  /** A drawing's menu. */
  drawing?: boolean
  /** An indicator's menu, on its line and its legend row. */
  indicator?: boolean
  /** Items left out of every menu, by id. */
  exclude?: readonly ContextMenuItem[]
}

/** A provider the API_PROVIDER_KEY picker lists, and the fields its key has. */
export interface ApiProvider {
  /** Its id, saved with the key: lower case letters, digits, '-' and '_'. */
  id: string
  name: string
  /** What the provider's API takes; none for a public one. */
  fields: ReadonlyArray<{ key: string; label: string; hint?: string }>
  /** A line under the fields. */
  note?: string
}

/** The API_PROVIDER_KEY picker in the top bar: which providers it lists, and where it saves. */
export interface ApiProviderKeyOptions {
  /** Default true when an object is given. */
  show?: boolean
  /** The providers it lists; default the data packages' own (Kite, Dhan, Groww, Binance, Kraken, Coinbase, Hyperliquid). */
  providers?: readonly ApiProvider[]
  /** Where a new key is saved: 'local' (this device, default) or 'session' (this tab, until it closes). */
  storage?: 'local' | 'session'
}

/** The saved API_PROVIDER_KEY: a provider's id and its fields' values. */
export interface ApiProviderKey {
  provider: string
  fields: Record<string, string>
}
