# Running with market data

[← All docs](README.md)

candl-charts-lite is the chart shell: drawing tools, indicators, layouts and the rest of the charting UI, with no providers of its own. Market data comes from two adapter packages:

| Package | Providers | Needs a server? |
|---|---|---|
| [`candl-charts-crypto-markets`](https://github.com/candl-live/candl-charts-crypto-markets) | Binance Spot, Binance Futures, Coinbase, Kraken, Hyperliquid | No. Everything is read from the venues' public APIs in the browser |
| [`candl-charts-indian-markets`](https://github.com/candl-live/candl-charts-indian-markets) | Kite Connect (Zerodha), Dhan, Groww | Yes. Its own small Node server handles the logins and the requests brokers don't allow from a browser |

Without an adapter, the chart shows "No market data". With one, its providers appear in the key button next to the market name. Its markets appear in the symbol search, and its bars on the chart.

This page covers two cases: running the demo in this repository, and adding the packages to your own app.

## What you need

- **Node 20 or newer** (`node -v`).
- **Read access to the GitHub repositories** `candl-live/candl-charts-lite`, `candl-live/candl-charts-crypto-markets` and `candl-live/candl-charts-indian-markets`. They are private, and npm installs them over SSH, so `ssh -T git@github.com` should greet you.
- **A CANDL_KEY.** Both adapter packages refuse to run without one. They check it in the browser, offline. A key works on the sites it was issued for, and always on `localhost` and `127.0.0.1`. The chart itself (this package) needs no key.
- **For Indian brokers, your own broker credentials:**
  - Kite: your own Kite Connect app's API key and API secret, from developers.kite.trade.
  - Dhan: your client ID and an access token.
  - Groww: an access token.

  Crypto needs none.

## 1. Run the demo in this repository

```sh
git clone git@github.com:candl-live/candl-charts-lite.git
cd candl-charts-lite
npm install
```

`npm install` builds the chart and installs both adapter packages from GitHub. Each one is built as it installs, which takes a minute or two the first time.

### Crypto only

```sh
npm run demo
```

This opens `http://127.0.0.1:5190/markets.html`. Add your key to the address:

```
http://127.0.0.1:5190/markets.html?candlKey=<your CANDL_KEY>
```

1. Press the key button next to the market name and pick a crypto provider, for example Binance. These need no login.
2. Press the market name, or just start typing on the chart, and pick a market.
3. The bars load and update live.

The page opens with layouts and desktops. Use the layout button on the right of the top bar to show several charts. Each chart can use its own provider.

### With Indian brokers (Kite, Dhan, Groww)

```sh
npm run demo:kite
```

This starts two things side by side, and Ctrl+C stops both:

| What | Address |
|---|---|
| The demo | `http://127.0.0.1:5190` |
| The indian-markets package server | `http://127.0.0.1:8765`, which serves `/kite`, `/dhan` and `/groww` |

The server prints `Kite redirect URL to register: http://127.0.0.1:8765/kite/callback`. Open `http://127.0.0.1:5190/markets.html?candlKey=<your CANDL_KEY>`.

**Kite Connect:**
1. In Kite's developer console, set your app's **Redirect URL** to exactly `http://127.0.0.1:8765/kite/callback`. Kite matches it exactly, so `127.0.0.1` is not `localhost` and the port must match too.
2. In the chart, press the key button and pick Kite Connect. The redirect URL is shown there with a Copy button.
3. Type your API key and API secret, and press **Log in**. Kite's own login page opens in a popup, where you sign in with your Zerodha ID, password and 2FA.
4. The popup closes, and the button shows Kite's icon and "logged in as …". Search a market (for example RELIANCE) and the bars load.

The API secret is used for that one login and never saved. The access token stays in the browser and ends at 6:00 AM IST the next day. The chart then asks you to log in again.

**Dhan:** pick Dhan, then type your client ID and an access token from web.dhan.co → Profile → Access DhanHQ APIs. Dhan's history needs its Data API subscription.

**Groww:** pick Groww, then type an access token from Groww → Settings → Trading APIs.

Dhan and Groww bars are built to their documentation but not yet tested with real accounts; see the indian-markets README.

### Demo address options

| Parameter | |
|---|---|
| `candlKey` | Your CANDL_KEY. Without it, no adapters are loaded |
| `kiteServer` | Where the package server's Kite routes are. Default `http://127.0.0.1:8765/kite` |
| `theme` | `dark` or `light`. Otherwise the system's setting |

## 2. Use the packages in your own app

### Install

```sh
npm install github:candl-live/candl-charts-lite \
  github:candl-live/candl-charts-crypto-markets \
  github:candl-live/candl-charts-indian-markets
```

Leave out the package you don't need. Each package builds itself as it installs. To take newer versions later, run the same command again.

### Wire them up

```html
<div id="chart" style="height: 600px"></div>
```

```js
import { init, initWorkspace } from 'candl-charts-lite'
import { cryptoMarkets } from 'candl-charts-crypto-markets'
import { indianMarkets } from 'candl-charts-indian-markets'

const candlKey = 'candl_…'   // your CANDL_KEY

const adapters = [
  cryptoMarkets({ candlKey }),
  indianMarkets({ candlKey, kiteServer: 'http://127.0.0.1:8765/kite' }),
]

// One chart:
const chart = init('chart', { adapters, topBar: true, drawings: { toolbar: true } })

// Or several charts with layouts and desktops:
// const workspace = await initWorkspace('chart', { adapters, topBar: true, drawings: { toolbar: true }, layout: '2h' })
```

| Option | |
|---|---|
| `cryptoMarkets({ candlKey })` | All five crypto providers |
| `indianMarkets({ candlKey, kiteServer })` | Kite, Dhan and Groww. `kiteServer` is where the package server's Kite routes are; Dhan's and Groww's routes sit next to it (`/dhan`, `/groww`) |
| `indianMarkets({ …, kite: false })` | Leaves a broker out (`kite`, `dhan` or `groww`) |

Everything else (top bar items, layouts, indicators, session breaks and so on) is set the same way as without adapters; see [Configuration](configuration.md). How adapters plug in is in [Adapters](adapters.md).

### Run the Indian markets server

The Indian brokers need the package's server, started from the package itself:

```sh
npx candl-charts-indian-markets server --port 8765 --host 127.0.0.1 --origins http://localhost:5173
```

`--origins` lists the pages allowed to use it: your app's address, comma separated. The server prints the Kite redirect URL to register in your Kite app.

| Flag | Environment | Default |
|---|---|---|
| `--port` | `PORT` | `8765` |
| `--host` | `HOST` | `127.0.0.1` |
| `--origins` | `ORIGINS` | `http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:5180,http://localhost:5180` |
| `--base` | `BASE` | `/kite` |

To mount it inside your own Node or Express server instead of running it separately:

```js
import { createMarketsServer } from 'candl-charts-indian-markets/server'
app.use(createMarketsServer({ allowedOrigins: ['https://charts.example.com'] }))
```

In production, run it behind your site over https and set your Kite app's redirect URL to `https://<your-site>/kite/callback`. Kite allows plain http only for `127.0.0.1`.

## If something doesn't work

| What you see | Why, and what to do |
|---|---|
| `npm install` fails with "Repository not found" or a permission error | You need read access to the three GitHub repositories, and SSH set up for GitHub |
| `npm install` hangs while fetching from GitHub | Stop it and run it again. A slow GitHub fetch sometimes stalls |
| "No market data: add an adapter package" | No adapters were given. In the demo, add `?candlKey=<key>` to the address |
| A refused CANDL_KEY message | The key is missing, mistyped, expired, or not issued for this site. On `localhost` and `127.0.0.1` any valid key works |
| "Pick a market" | The chart has no market yet, or its saved market's provider isn't installed. Search for one |
| Kite's login page says the redirect URL doesn't match | The app's Redirect URL must be exactly what the server prints, with the same host and port |
| The Kite login popup closes but nothing happens | The page's address isn't in the server's `--origins` list, or the popup was blocked. Allow popups for the page |
| The server says the port is taken | Something else is on 8765. Stop it, or use `--port` and register the matching redirect URL in Kite |
| "Session ended, log in again" | Kite and Groww tokens end at 6:00 AM IST, and Dhan's after 24 hours. Log in again from the key button |

## See also

- [Adapters](adapters.md): the adapter interface, for writing your own provider.
- [Data provider key](api-provider-key.md): the key button, logins and session ends.
- [Layouts and desktops](workspace.md).
- The adapter repositories' READMEs: each broker and venue in detail.
