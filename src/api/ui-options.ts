// The options of the parts that open on demand: the right-click menus, the bar over a selection,
// the API_PROVIDER_KEY picker and the symbol search. Their code is in chunks fetched when first used (src/api/ui/).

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

/** The API_PROVIDER_KEY picker in the top bar: where it saves. It lists the adapters' providers (see docs/adapters.md). */
export interface ApiProviderKeyOptions {
  /** Default true when an object is given. */
  show?: boolean
  /** Where a new key is saved: 'local' (this device, default) or 'session' (this tab, until it closes). */
  storage?: 'local' | 'session'
}

/** A provider's saved API_PROVIDER_KEY: its id, its typed fields, and the session its login made. */
export interface ApiProviderKey {
  provider: string
  fields: Record<string, string>
  /** What the provider's login made (its tokens): gone when the session ends or on logout. */
  session?: Record<string, string>
  /** Who is logged in. */
  user?: string
  /** When the session ends, epoch ms; kept after it ended (without `session`). */
  expiresAt?: number
}

/** The apiProviderKeyExpired event: whose session ended, and why. */
export interface ApiProviderKeyExpiredEvent {
  provider: string
  /** 'time': its expiresAt passed; 'refused': the adapter said the provider refused the session. */
  reason: 'time' | 'refused'
}
