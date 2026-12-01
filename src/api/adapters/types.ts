// The adapter interface: how an installed adapter package gives the chart its providers, their
// markets and their bars. The chart itself knows no provider: it lists what `adapters` gives,
// keeps each provider's key in this browser, and asks the provider for everything else.
// Types only: nothing here is in the code a page downloads. See docs/adapters.md.
import type { DataLoader, SymbolInfo } from '../types'

/** A field the key picker shows for a provider: its own credentials. */
export interface ProviderField {
  /** The key it is saved under: lower case letters, digits and '_'. */
  key: string
  label: string
  hint?: string
  /** Typed for the login only and handed to `login`; never saved. Needs `login`. */
  secret?: boolean
}

/** What the browser keeps for a provider, as `ctx.key()` hands it back. */
export interface ProviderKey {
  /** The typed fields (never a secret one). */
  fields: Readonly<Record<string, string>>
  /** What the provider's login made (its tokens): gone when the session ends or on logout. */
  session?: Readonly<Record<string, string>>
  /** Who is logged in, as the provider names them. */
  user?: string
  /** When the session ends, epoch ms. Kept after it ended (without `session`), so the chart can say so. */
  expiresAt?: number
}

/** What a login gives back: the chart saves it (never a secret field). */
export interface ProviderLoginResult {
  /** The typed fields to keep; default the non-secret ones that were typed. */
  fields?: Record<string, string>
  /** The session: tokens the provider's API takes. */
  session: Record<string, string>
  user?: string
  expiresAt?: number
}

/** What the chart hands a provider with each call. */
export interface ProviderContext {
  /** The provider's id. */
  readonly provider: string
  /** This provider's saved key, read now; null when none is saved. */
  key(): ProviderKey | null
  /**
   * The provider refused the session (or it ran out): the chart clears `session`, keeps the
   * typed fields, sends apiProviderKeyExpired and asks for a new login.
   */
  sessionEnded(reason: 'time' | 'refused'): void
  /** For `search`: aborted when a newer query replaces this one, or the window closes. */
  readonly signal?: AbortSignal
}

/** A market a provider lists, as its `search` gives it back. */
export interface Instrument {
  /** The provider's own id for it, what its API takes (kept on the symbol as `nativeId`). */
  id: string
  /** What the row and the top bar show. */
  ticker: string
  name?: string
  /** Where it trades. */
  exchange?: string
  /** What it is: 'spot', 'perpetual', 'stock', 'index', 'future', 'etf'… (the search's tabs). */
  type?: string
  /** A logo's https address, only when the provider gives one. */
  logo?: string
  /** The smallest price step: the chart's price decimals follow it. */
  tickSize?: number
  /** Price decimals, when the provider gives them in place of a tick size. */
  pricePrecision?: number
  /** The provider's segment, when its API takes one with the id (kept on the symbol as `segment`). */
  segment?: string
  base?: string
  quote?: string
  /** Optional. The exchange's IANA time zone ('Asia/Kolkata', 'America/New_York'): the chart's session breaks fall on its days. */
  timezone?: string
  /** Optional. The regular session in `timezone`, 'HHMM-HHMM' ('0915-1530'): a session break falls where it opens. */
  session?: string
  /** The provider's id: the chart fills it in. */
  provider?: string
}

/**
 * One provider: its name, its key fields or login, its search and its bars. Everything that is
 * particular to the provider is here, in the adapter package.
 */
export interface ProviderAdapter {
  /** Unique across the adapters on the page: lower case letters, digits, '-' and '_'. */
  id: string
  /** What the picker and the search show. */
  name: string
  /** Which market it belongs to, as the adapter names it: the picker groups providers by it. */
  market: string
  /**
   * Its mark, shown 20 px on the key button while the chart uses this provider, in the picker and
   * on the symbol search's tab: SVG markup (scripts, event handlers and links are taken out of it,
   * as from a top bar button's icon) or an image's address. Without it, its name's first letter on
   * a badge.
   */
  icon?: string
  /** The key fields the picker shows; none (or empty) for a public provider. */
  fields?: readonly ProviderField[]
  /** A line under the fields. */
  note?: string
  /** Shown under the fields: an address to register with the provider (with Copy), and a note. */
  help?: { redirectUrl?: string; note?: string }
  /**
   * The provider's login, called from the picker's button press (so a popup it opens isn't
   * blocked) with the typed fields, secret ones included. Without it, the picker saves the typed
   * fields as they are.
   */
  login?(fields: Readonly<Record<string, string>>, ctx: ProviderContext): Promise<ProviderLoginResult>
  /** Ends the session at the provider; the chart clears it either way. */
  logout?(saved: ProviderKey, ctx: ProviderContext): Promise<void>
  /**
   * The markets matching `query`, straight from the provider, best first (the chart keeps the
   * order and shows up to 100). `query` is trimmed; '' asks for the provider's default list (or
   * none). Reject with an error whose `reason` is 'login' when the provider needs a login first.
   */
  search(query: string, ctx: ProviderContext): Promise<readonly Instrument[]>
  /** The market for a ticker, for a symbol set with `provider` but without `nativeId`. */
  resolve?(ticker: string, ctx: ProviderContext): Promise<Instrument | null>
  /**
   * The bars (and live updates) for this provider's markets: made once per chart. The symbol it is
   * asked for carries `provider`, `nativeId` and, when the instrument had them, `segment` and
   * `instrumentType`. A getBars that rejects with `reason: 'login'` makes the chart ask for a login.
   */
  loader(ctx: ProviderContext): DataLoader
}

/** An adapter package's export, e.g. `cryptoMarkets({ candlKey })`: its providers. */
export interface ChartAdapter {
  id: string
  providers: readonly ProviderAdapter[]
}

/** The symbol search, opened by the top bar's market. On with adapters. */
export interface SymbolSearchOptions {
  /** Default true when an object is given. */
  show?: boolean
  /** Which instruments are listed: false leaves one out. */
  filter?: (instrument: Instrument) => boolean
  /** Told the pick before the chart switches: a SymbolInfo to set instead, or false to set nothing. */
  onSelect?: (instrument: Instrument, symbol: SymbolInfo) => SymbolInfo | false | void
  /** Milliseconds between the last key press and the search. Default 250. */
  debounce?: number
  /** A letter or digit typed on the chart opens the search with it in the box. Default true. */
  typeToOpen?: boolean
}

/** The symbolChange event: the market the symbol search switched to. */
export interface SymbolChangeEvent {
  symbol: SymbolInfo
  instrument: Instrument
}
