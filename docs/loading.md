# What a page downloads

[← All docs](README.md)

The chart itself is one small file and the core chunk it imports: about 270 kB, 84 kB gzipped, in the minified build (`dist/browser/`). What only some charts use is fetched the first time a chart needs it, from the `chunks/` folder beside it:

| Part | Fetched when | Size (gzipped) |
|---|---|---|
| Drawing tools and their sidebar | the chart is made with the `drawings` option, a drawing call is made (`setDrawingTool`, `importDrawings`…), or its symbol has saved drawings | about 88 kB |
| Built-in indicators (their scripts and the engine that runs them in workers) | the first `createIndicator` of a built-in | about 101 kB |
| The script parser | only to show where a script has a syntax error | about 34 kB |
| The top bar | the chart is made with the `topBar` option, `setTopBar` shows it, or `openIndicatorMenu()` is called | about 11 kB |
| The indicator popup | it first opens | about 7 kB |
| The script editor (the popup's Custom tab) | the Custom tab, or a legend row's `{ }`, first opens it | about 11 kB |
| `createScriptIndicator` | its first call | under 1 kB |
| The buttons after the indicators' legend rows (eye, gear, `{ }`, ×) | the first indicator row shows | about 3 kB |
| An indicator's settings | they first open | about 4 kB |
| An indicator's code (the row's `{ }`) | it first opens | about 2 kB |
| The right-click menus | the first right-click on the chart | about 3 kB |
| The chart settings | they first open | about 8 kB |
| The bar over a selection | a drawing or an indicator is first selected | about 4 kB |
| A drawing's settings | they first open | about 6 kB |
| The API_PROVIDER_KEY picker | its key button in the top bar is first pressed | about 7 kB |
| The adapters (the bars router, the session watch) | a chart is given `adapters` | about 3 kB |
| The symbol search | the top bar's market is first pressed | about 5 kB |
| What the menus, dialogs and the selection bar share (the menu, the window, the palette, their look and words) | with the first of them | about 15 kB in all, in a few small files |
| The bottom bar | the `bottomBar` option, or `setBottomBar` shows it | about 5 kB |
| The right bar | the `rightBar` option, or `setRightBar` shows it | about 4 kB |
| The bars' shared words and colours | with the first of the bars | about 2 kB |
| The logo | the logo shows (the default; `logo: false` turns it off) | about 2 kB |
| Several charts and desktops | `initWorkspace` is called | about 11 kB |
| The layout and desktops menus | one of them first opens | about 5 kB (and the drop-down they share with the top bar, about 4 kB) |

Indicators of your own (`createCustomIndicator`) compute with none of these; their legend rows fetch only the buttons.

`dist/candl-charts.js` and `dist/chunks/` hold the same code left readable, for a bundler to minify; served as they are, they are about a quarter larger (the core is about 113 kB gzipped). The build fails when the core, a chunk or the UMD file grows past its budget (`scripts/check-entry.mjs`).

Calls don't wait: `createIndicator` returns its id at once, and a tool armed or drawings imported before the drawing tools arrive are applied when they do. Until then `getDrawings()` lists nothing. `chart.ready()` resolves once everything the chart has asked for has loaded (the logo and the top bar among them), with `true`, or with `false` when a part could not be fetched (the chart's `error` event says which, and the next call that needs that part tries again):

```ts
const chart = init('chart', { drawings: { toolbar: true } })!
chart.createIndicator('RSI')
await chart.ready()   // the drawing sidebar is there and RSI has values
```

Serve `dist/browser/` as it is, so the chunks sit next to `candl-charts.js`. A page that knows it will use both can start fetching the chunks early with `<link rel="modulepreload">`. The UMD file (`dist/candl-charts.umd.js`, for a plain `<script>` tag) has everything in it (about 410 kB gzipped) and fetches nothing.
