# candl-charts-lite

Financial charts on canvas: candles, 112 built-in indicators (and your own, from a function or a script), drawing tools, layouts and desktops, periods. The chart is a shell: it has no providers, no symbol lists and no market data. Those come from **adapter packages** installed next to it, and only their providers are shown. Without one, nothing is rendered but a note that there is no data.

> **Before you use it:** the package is free for **noncommercial use only**, the **CandL logo must stay** on every chart, and it sends **anonymous usage counts** to CandL that **cannot be turned off** (installs, and which drawing tools, indicators and markets are used). See [Usage counts](#usage-counts) and [Licence](#licence).

## With adapters

```shell
npm install github:candl-live/candl-charts-lite
# adapter packages (no key needed)
npm install github:candl-live/candl-charts-crypto-markets github:candl-live/candl-charts-indian-markets
```

```ts
import { init } from 'candl-charts-lite'
import { cryptoMarkets } from 'candl-charts-crypto-markets'
import { indianMarkets } from 'candl-charts-indian-markets'

const chart = init('chart', {
  topBar: true,
  adapters: [cryptoMarkets(), indianMarkets({ /* its server's address: see its README */ })],
})!
chart.setPeriod({ span: 1, type: 'hour' })
// The top bar's market opens the symbol search (each provider searched as you type); a pick loads its bars.
```

The adapter packages' READMEs list their providers and options; [docs/adapters.md](docs/adapters.md) has the interface, for writing one. The demo (`npm run demo`) has both, in a workspace of several charts and desktops. To set it all up step by step, see [Running with market data](docs/running-with-market-data.md).

## Data of your own

`setDataLoader` is the low-level hook the adapters use. It is still there for data you make yourself (a file, a test), as below; for market data, use adapters.

## Setting up a chart

Give the chart an element to live in. It fills the element and follows its size, so give the element a height.

```html
<div id="chart" style="height: 480px"></div>
```

```ts
import { init, dispose } from 'candl-charts-lite'

const chart = init('chart')! // an element id, or the element itself; null (hence the !) when the page has no such element
chart.setSymbol({ ticker: 'BTCUSDT', pricePrecision: 2 })
chart.setPeriod({ span: 1, type: 'day' })
chart.setDataLoader({
  getBars: ({ type, timestamp, symbol, period, callback }) => {
    callback([
      { timestamp: 1517846400000, open: 7424.6, high: 7511.3, low: 6032.3, close: 7310.1, volume: 224461 },
      // ...oldest first; timestamps are milliseconds
    ])
  },
})

// later
dispose('chart')
```

The bars load once the symbol, period and loader are all set, in any order. Changing any of them loads again.

## Configuration

Everything else is optional and set when the chart is made, or changed later:

```ts
const chart = init('chart', {
  theme: 'dark',
  legend: { volume: false },                 // the legend at the top left, part by part
  crosshair: true,
  barDetails: true,                          // hold the mouse on a bar for its details
  controls: { priceAxis: { show: 'hover', buttons: ['auto', 'log'] } },
  drawings: { toolbar: true, magnet: 'weak' },
  topBar: true,                              // the market, time frames, chart types, indicators, a picture, full screen
  bottomBar: true,                           // ranges 1D to All, Go to, a UTC clock
  rightBar: true,                            // Layers: what is on the chart
  styles: { candle: { type: 'candles' }, grid: { show: true } },
})!

chart.createIndicator('VOL')
chart.createIndicator('MA', { params: { period: 20 } })
```

[Configuration](docs/configuration.md) lists every option, its default and the call that changes it later.

## Several charts and desktops

`initWorkspace` puts several charts in one container, in any of candl.live's 42 layouts, with one top bar, sidebar, bottom bar and right bar acting on the chart in use, and desktops: separate sets of charts, kept in the browser or by your server. Its code is a chunk of its own, fetched only by `initWorkspace`.

```ts
import { initWorkspace } from 'candl-charts-lite'

const ws = (await initWorkspace('charts', {
  topBar: true,                       // the layout button and the desktops menu go at its right
  drawings: { toolbar: true },
  symbol: { ticker: 'BTCUSDT', pricePrecision: 2 },
  period: { span: 1, type: 'hour' },
  dataLoader: myLoader,               // every chart asks it for its own symbol and period
  layout: '4',                        // two by two
}))!

ws.setSync({ symbol: true, crosshair: true })
ws.createDesktop('Stocks')
```

[Several charts and desktops](docs/workspace.md) has the layouts, the sync switches, the dividers, the desktops and where they are kept. A page with one chart from `init()` can offer them too: `layouts: true` puts the layout and desktops buttons in its top bar, and their first use turns the chart into a workspace, the chart as chart 1 ([From one chart to a layout](docs/workspace.md#from-one-chart-to-a-layout)); `toWorkspace(chart)` does it from code.

## Installing with npm

In a project that uses npm and a bundler, install the package straight from its repository. npm builds it as it installs, which takes about half a minute.

```sh
npm install github:candl-live/candl-charts-lite
```

```ts
import { init } from 'candl-charts-lite'
```

Your bundler picks up the chart's core and keeps the drawing tools and built-in indicators as separate files, fetched when a chart uses them. The types work with `import` and with `require`, under TypeScript's `bundler`, `node16` and `nodenext` module resolution. To take a newer version later, run the same command again.

Things to know:

- **What happens on install:** npm clones the repository and builds it on your machine (the `prepare` script), so `dist/` doesn't need to be in the repository. Running `npm install` inside the package itself builds it too.
- **Access:** if the repository is private, the install works only for people who have access to it.
- **Versions:** the command above takes the latest `main`. No releases are tagged yet; once they are, a version can be pinned with `npm install github:candl-live/candl-charts-lite#v0.1.0` (the tag's name after the `#`).
- **Licence:** noncommercial use only, the CandL logo stays on the chart, and the package sends anonymous usage counts. See [Licence](#licence) and [Usage counts](#usage-counts).

## Using it on your own website

You don't need npm on your site. Build the package once, copy the built files to your site, and load them from a page.

**1. Build the files** (once, and again whenever the package changes):

```sh
cd candl-charts-lite
npm install
npm run build
```

**2. Copy them to your site.** Pick one of the two ways below and copy what it lists from `dist/` into a folder your site serves, for example `vendor/candl-charts/`.

### As a module (recommended)

Copy everything in `dist/browser/`: `candl-charts.js` and its `chunks/` folder. This is the build made for serving as it is: minified, without source maps. Keep `chunks/` next to `candl-charts.js`; the chart fetches from it. The page first downloads about 83 kB gzipped, and fetches the drawing tools, the built-in indicators and the bars round the chart only when a chart uses them (and the logo's small chunk).

(`dist/candl-charts.js` and `dist/chunks/` are the same code left readable, for a bundler to minify: about 113 kB gzipped if served as they are.)

```
your-site/
  index.html
  vendor/candl-charts/
    candl-charts.js
    chunks/
```

```html
<div id="chart" style="height: 480px"></div>

<script type="module">
  import { init } from './vendor/candl-charts/candl-charts.js'

  const chart = init('chart', { theme: 'light' })
  chart.setSymbol({ ticker: 'BTCUSDT', pricePrecision: 2 })
  chart.setPeriod({ span: 1, type: 'day' })
  chart.setDataLoader({
    getBars: async ({ callback }) => {
      const bars = await fetch('/your-bars.json').then((response) => response.json())
      callback(bars)   // [{ timestamp, open, high, low, close, volume }, ...] oldest first, timestamp in milliseconds
    },
  })
  chart.createIndicator('VOL')
</script>
```

To import it by name (`from 'candl-charts-lite'`) in several scripts, add an import map before them:

```html
<script type="importmap">
  { "imports": { "candl-charts-lite": "./vendor/candl-charts/candl-charts.js" } }
</script>
```

### As a plain script tag

Copy only `dist/candl-charts.umd.js`. It is one file with everything in it (about 410 kB gzipped) and fetches nothing else. The package is then available as `CandlCharts`. (`dist/candl-charts.umd.cjs` is the same file under the name Node's `require` needs.)

```html
<div id="chart" style="height: 480px"></div>

<script src="./vendor/candl-charts/candl-charts.umd.js"></script>
<script>
  const chart = CandlCharts.init('chart')
  chart.setSymbol({ ticker: 'BTCUSDT' })
  chart.setPeriod({ span: 1, type: 'day' })
  chart.setDataLoader({ getBars: ({ callback }) => callback(myBars) })
</script>
```

### Things to know

- **Serve the page from a web server.** Opening the HTML file straight from disk (`file://`) doesn't work for modules.
- **Give the chart's element a height.** The chart fills its element and follows its size.
- **Content Security Policy:** if your site sets one, the chart needs three things from it, listed under [Content Security Policy](#content-security-policy) below.
- **Source maps** (`.map` files) are made by `npm run build` for debugging the package itself; they aren't in the installed package, and the built files don't point to them. `dist/types/` and `dist/types-cjs/` are only for TypeScript projects.
- **Updating:** replace the whole folder with a fresh build. The chunk file names change with each build, so don't mix files from two builds.

Everything the chart can be told is in [Configuration](docs/configuration.md).

## Content Security Policy

A site that sends a `Content-Security-Policy` header has to allow what the chart does, or parts of it stop working without any message on the page (the browser's console names each refusal):

| The policy needs | For | Without it |
|---|---|---|
| `script-src ... 'unsafe-eval'` | The built-in indicators. Each one is a small script the chart compiles when it is first added, on the page and in its workers | Built-in indicators show no values (the console says each "failed to load"). The chart, the drawing tools and indicators from your own function (`createCustomIndicator`) still work |
| `worker-src blob:` | The built-in indicators' workers, which the chart starts from a `blob:` address | The workers can't start, and built-in indicators show no values |
| `style-src ... 'unsafe-inline'` | The buttons on the chart, the bar details card, the drawing sidebar, the top, bottom and right bars, the indicator menu and the logo, whose styles the chart adds in a `<style>` element | Those are shown unstyled. The chart itself is drawn on a canvas and is not affected |
| `connect-src https://api.candl.live` | The anonymous usage counts (see [Usage counts](#usage-counts)) | The counts aren't sent; nothing else changes |

```
Content-Security-Policy: script-src 'self' 'unsafe-eval'; worker-src blob:; style-src 'self' 'unsafe-inline'
```

`'unsafe-eval'` weakens a policy's protection against injected scripts, so weigh it: a page that shows only indicators from its own functions does not need it.

## Documentation

| Page | What's in it |
|---|---|
| [Getting started](docs/getting-started.md) | Making a chart, the symbol and period, the data loader, and what happens when a load fails |
| [Configuration](docs/configuration.md) | Every option `init` takes, its default, and how to change it later |
| [Styles](docs/styles.md) | Colours, chart types, grid, axes, price marks, watermark, time zone; the light and dark defaults |
| [Buttons on the chart](docs/controls.md) | Zoom and scroll buttons, pane buttons, indicator row buttons, price axis buttons, and your own |
| [Indicators](docs/indicators.md) | Adding, hiding and removing indicators; indicators from your own function |
| [Built-in indicators](docs/built-in-indicators.md) | All 112, by category, with their names and inputs |
| [Top bar, indicator menu, right bar and logo](docs/top-bar.md) | The bar along the top, the menu that adds and edits indicators, the right bar with Layers, the CandL logo |
| [Bottom bar](docs/bottom-bar.md) | The range buttons (1D to All), Go to a date, and the UTC clock under the chart |
| [Right-click menus](docs/context-menus.md) | The menus on the chart, the price axis, a drawing and an indicator; turning them off or leaving items out |
| [Chart settings](docs/chart-settings.md) | The settings window: candles, the status line, scales and lines, the canvas and the watermark |
| [Indicator popup](docs/indicator-popup.md) | candl.live's indicator window: search, favourites, adding by keyboard |
| [Script editor](docs/script-editor.md) | The Custom tab: indicators of your own in the script language, the saved scripts, a built-in's code; `createScriptIndicator` |
| [Indicator settings](docs/indicator-settings.md) | An indicator's inputs, line colours and visibility |
| [Selection bar](docs/selection-bar.md) | The bar over a selected drawing or indicator |
| [Drawing settings](docs/drawing-settings.md) | A drawing's style, text, coordinates and visibility; `getDrawingStyle` and `setDrawingStyle` |
| [Running with market data](docs/running-with-market-data.md) | Step by step: run the demo with the crypto and Indian markets packages, add them to your own app, start the Indian markets server, and fix common problems |
| [Adapters](docs/adapters.md) | Where the providers, their markets and the bars come from: the adapter packages, the symbol search, sessions |
| [API_PROVIDER_KEY picker](docs/api-provider-key.md) | The adapters' providers' keys and logins, saved in the browser |
| [Several charts and desktops](docs/workspace.md) | `initWorkspace`: candl.live's 42 layouts, Sync in layout, dividers, maximize, desktops kept in the browser or by your server |
| [Drawing tools](docs/drawing-tools.md) | The 63 tools, the sidebar, the magnet, saving and restoring drawings |
| [What a page downloads](docs/loading.md) | The core (about 83 kB gzipped), what is fetched on first use, and `chart.ready()` |
| [API reference](docs/api.md) | Every export, method and event, with what it returns |
| [Developing the package](docs/development.md) | Building, the tests, and the measurements |

## Usage counts

The package counts, anonymously, how it is used and sends the counts to CandL. [NOTICE](NOTICE) has the full account; in short:

- **Who:** each install gives itself a random id when it is installed (`scripts/postinstall.mjs` writes it into the built files). Where no install script ran, the id is made in the browser. It stands for an install, not a person or an account.
- **At install, once:** the package's name and version, the id, whether it was a CI or build machine, the operating system family and Node's major version.
- **From a page:** the package's name and version, the id, the page's hostname, and how many times it was used (once a day per browser), which drawing tools were placed, which built-in indicators were added (your own are counted as `custom` or `script`, never by name) and which markets the charts showed (`binance:BTCUSDT`).
- **Never:** cookies, anything typed, API keys or provider credentials, prices, drawings, or the page's address beyond its hostname.

The counts are a condition of the [licence](LICENSE) and cannot be turned off: there is no option or setting for it. Only a browser driven by a program (an automated test, a crawler) and code with no page (Node) send nothing. Where the install script didn't run (`npm install --ignore-scripts`), pages count under an id made in the browser. A count that can't be sent is dropped; nothing waits on it.

## Licence

[LICENSE](LICENSE): the PolyForm Noncommercial License 1.0.0 with two additional conditions.

- **Noncommercial use only.** Commercial use is not permitted; ask CandL for a commercial licence.
- **The CandL logo stays.** The logo a chart shows, and its link to candl.live, must not be removed, hidden, replaced or unlinked.
- **Usage counts.** The package sends the anonymous counts described above. They are mandatory: you must not turn them off, block them or remove them.

## Running the demo

The demo (`demo/index.html` and `demo/main.js`) is a workspace (`initWorkspace`): two charts side by side on a first visit, the layout button and the desktops menu at the right of the top bar, the desktops kept in this browser. Its charts have every option written out, the first with four indicators, the drawing sidebar, the top bar, the indicator menu, the bottom bar and the right bar. With the sample data its top bar offers 1D, 1W and 1M (the daily bars joined into weeks and months) and its ranges 1M to All in those (no 1D or 5D); with `?live`, 1m, 5m, 15m and 1h (the minute bars joined) and the ranges 1D, 5D, 1M, 3M and All.

**From the source** (changes show at once):

```sh
cd candl-charts-lite
npm install
npm run dev
```

Then open the address it prints, usually `http://localhost:5173/`.

**From the built files**, with any static server (for example VS Code's Live Server):

```sh
npm install
npm run build
```

Then serve the `candl-charts-lite` folder itself, not `demo/`, because the demo loads `../dist/`. Open `demo/index.html`.

**Options in the address:**

| Add to the address | What it does |
|---|---|
| `?theme=dark` or `?theme=light` | Sets the theme; without it the demo follows your system |
| `?live` | A made-up market on 1-minute bars that ticks every second, in place of the sample data |

**As a folder to host anywhere:** `npm run demo:site` builds the package and writes `demo-site/`, the demo with the library beside it, ready for any static host.

The sample data is `demo/sample-ohlcv.json`. In the browser console, `chart` is the active chart and `ws` the workspace, so you can try calls such as `chart.createIndicator('MACD')` or `ws.setLayout('4')`.

## Develop

```sh
npm install
npm run dev            # the demo page, served from the source
npm test               # unit tests
npm run test:browser   # builds, then the browser tests
npm run build          # dist/: ES module with its chunks, the same minified (dist/browser), UMD and type definitions
```

More in [Developing the package](docs/development.md).
