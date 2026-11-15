# What a page downloads

[← All docs](README.md)

The chart itself is one small file (`dist/candl-charts.js` and the core chunk it imports: about 330 KB, 93 KB gzipped). What only some charts use is fetched the first time a chart needs it, from `dist/chunks/` beside it:

| Part | Fetched when | Size (gzipped) |
|---|---|---|
| Drawing tools and their sidebar | the chart is made with the `drawings` option, a drawing call is made (`setDrawingTool`, `importDrawings`…), or its symbol has saved drawings | about 105 KB |
| Built-in indicators (their scripts and the engine that runs them in workers) | the first `createIndicator` of a built-in | about 110 KB |
| The script parser | only to show where a script has a syntax error | about 41 KB |

Indicators of your own (`createCustomIndicator`) need none of these.

Calls don't wait: `createIndicator` returns its id at once, and a tool armed or drawings imported before the drawing tools arrive are applied when they do. Until then `getDrawings()` lists nothing. `chart.ready()` resolves once everything the chart has asked for has loaded:

```ts
const chart = init('chart', { drawings: { toolbar: true } })
chart.createIndicator('RSI')
await chart.ready()   // the drawing sidebar is there and RSI has values
```

Serve `dist/` as it is, so the chunks sit next to `candl-charts.js`. A page that knows it will use both can start fetching the chunks early with `<link rel="modulepreload">`. The UMD file (`dist/candl-charts.umd.cjs`, for a plain `<script>` tag) has everything in it and fetches nothing.
