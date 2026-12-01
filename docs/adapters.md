# Adapters: where the markets and bars come from

candl-charts-lite is the chart: candles, indicators, drawing tools, layouts, periods. It has no
providers, no symbol lists and no market data of its own. Those come from **adapter packages**,
installed next to it and passed to `init` or `initWorkspace`:

```js
import { init, initWorkspace } from 'candl-charts-lite'
import { indianMarkets } from 'candl-charts-indian-markets'
import { cryptoMarkets } from 'candl-charts-crypto-markets'

const adapters = [indianMarkets({ candlKey: CANDL_KEY /* and its server's address: see its README */ }), cryptoMarkets({ candlKey: CANDL_KEY })]

const chart = init('chart', { topBar: true, adapters })
// or several charts: initWorkspace('charts', { topBar: true, adapters })
```

Each adapter package lists its own options in its README.

```shell
npm install github:candl-live/candl-charts-lite
npm install github:candl-live/candl-charts-crypto-markets github:candl-live/candl-charts-indian-markets
```

The adapter packages ask for a CANDL_KEY and check it themselves, offline (no other package is
needed for it). The chart itself needs no key. When an adapter refuses a load (a key it doesn't
accept, a market it can't find), the chart says so in the adapter's words.

## What the chart does with them

- **No adapters:** there are no providers and no data. The chart says so ("No market data") until
  an adapter is given (or a data loader, below).
- **The key picker** (the top bar's key button, right after the market) lists the adapters' providers and nothing else,
  grouped by their market. It shows each provider's fields, its login button, an address to
  register with it (with Copy) and its notes. It is on by default when a provider has fields or a
  login; `apiProviderKey: false` hides it. The button shows the icon of the provider the chart uses
  while it is in use (see [the button's icon](api-provider-key.md#the-buttons-icon)).
- **The symbol search** (the top bar's market) has the adapters' providers as tabs, each with its icon. As you type,
  it asks the selected provider (`search`), a quarter of a second after the last key, and lists
  what comes back in the provider's order. The chart keeps no instrument lists: nothing in
  IndexedDB, nothing saved.
- **The bars:** a pick sets the chart's symbol with `provider` and `nativeId` on it, and that
  provider's `loader` gives the bars and live updates. In a workspace each chart has its own
  provider and symbol, kept with its desktop.
- **Sessions:** a provider with a login keeps its session in this browser. When `expiresAt`
  passes, or the adapter says the provider refused it (`ctx.sessionEnded`), the session is
  cleared, the chart sends `apiProviderKeyExpired`, and the top bar asks to log in again.

## The interface

The types are exported: `ChartAdapter`, `ProviderAdapter`, `ProviderField`, `ProviderContext`,
`ProviderKey`, `ProviderLoginResult`, `Instrument`.

```ts
interface ChartAdapter { id: string; providers: readonly ProviderAdapter[] }

interface ProviderAdapter {
  id: string                    // unique on the page: 'a-z0-9-_'
  name: string
  market: string                // the picker groups by it
  icon?: string                 // SVG markup or an image's address: its mark (else its first letter)
  fields?: ProviderField[]      // { key, label, hint?, secret? }: secret ones go to login only, never saved
  note?: string
  help?: { redirectUrl?: string; note?: string }
  login?(fields, ctx): Promise<ProviderLoginResult>   // { fields?, session, user?, expiresAt? }
  logout?(saved, ctx): Promise<void>
  search(query, ctx): Promise<Instrument[]>
  resolve?(ticker, ctx): Promise<Instrument | null>
  loader(ctx): DataLoader
}

interface ProviderContext {
  provider: string
  key(): ProviderKey | null     // { fields, session?, user?, expiresAt? } for this provider
  sessionEnded(reason: 'time' | 'refused'): void
  signal?: AbortSignal          // search: aborted when a newer query replaces it
}
```

Rules an adapter keeps:

- **Everything particular to a provider is in the adapter:** names, hosts, logins, popups, symbol
  formats, ranking, periods, paging, live streams. The chart only renders what the descriptor says.
- **`icon`** is drawn 20 px, on the key button, beside the picker's drop-down and on the search's tab.
  SVG markup is cleaned as a top bar button's icon is (no scripts, event handlers or links, nothing
  loaded from elsewhere), so give the mark inline: shapes and colours in the markup, nothing fetched.
  An image's address (`https:`, `data:image/…` or a path) is shown as an image. Without one, the
  chart draws the name's first letter on a badge.
- **`search(query)`** goes to the provider (or the adapter's own server where the provider blocks
  browsers). `''` asks for a default list, or none. Up to 100 rows are shown, in the order given.
  An in-memory cache for the page's lifetime is the adapter's choice; nothing is to be stored.
- **The key** comes from `ctx.key()`, read at each call: adapters never read browser storage.
  Without a key or session, reject with an error whose `reason` is `'login'`: the search and the
  chart then ask for a login instead of failing.
- **`loader(ctx)`** is made once per chart and provider. Its `getBars` and `subscribeBar` get the
  symbol the search set: `provider`, `nativeId`, and `segment` and `instrumentType` when the
  instrument had them.
- **A symbol set by hand** with `provider` but no `nativeId` is looked up with `resolve(ticker)`.

## Sessions and time zones

An `Instrument` may say where and when its market trades, both optional:

| Field | What it is | What the chart does with it |
|---|---|---|
| `timezone` | The exchange's IANA time zone: `'Asia/Kolkata'`, `'America/New_York'`, `'Etc/UTC'` | Session breaks fall on that zone's days |
| `session` | The regular session in that zone, `'HHMM-HHMM'`: `'0915-1530'`, `'0930-1600'`, `'1700-1700'` | A session break falls where it opens |

A pick copies both onto the chart's symbol. Without them, the breaks fall on days in the chart's own time zone (UTC by default), which suits a market that trades round the clock. See [Session breaks](styles.md#session-breaks).

## Typing to search

A letter or digit typed while a chart has the focus (or on the page, when nothing that takes text has it) opens its symbol search with that key in the box, and what is typed next goes on there. Keys with Ctrl, Cmd or Alt, keys typed into a text field and keys while a dialog is open are left alone. In a workspace it is the active chart's search; with several charts of their own on a page, the last one pressed.

What is typed that reads as a time frame (`15` or `15m` minutes, `4h`, `1D`, `2w`, `1M` a month) is offered first: **Switch to 15m**, which sets the chart's period. `symbolSearch: { typeToOpen: false }` turns typing to search off.

## A market whose provider isn't given

A market kept from before (a desktop's chart, a workspace's `symbol` option) whose `provider` none of the adapters given has is not loaded: the chart asks for a market to be picked, with Search markets. A market the page sets itself with `setSymbol` from a provider it hasn't given says so ("No provider for …").

## Data loaders

`setDataLoader(loader)` still works. It is the low-level hook: adapters give the chart a loader
the same way. The last one set wins, so a page that calls `setDataLoader` after `init` replaces the
adapters' loader on that chart. Use adapters for market data; use a loader of your own only for
data you make yourself (a file, a test).

## Keys

`getApiProviderKey(provider?)` gives a provider's saved key (`{ provider, fields, session?, user?,
expiresAt? }`), the last one saved without an id. Every provider keeps its own key, so several can
be logged in at once. They are kept together under one storage key (`candl-charts-data.provider.v1`),
in localStorage or sessionStorage, never sent anywhere by the chart. See
[api-provider-key.md](api-provider-key.md).
