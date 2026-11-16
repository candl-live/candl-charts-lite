# Getting started

[← All docs](README.md)

Give the chart an element to live in. It fills the element and follows its size, so give the element a height.

```html
<div id="chart" style="height: 480px"></div>
```

```ts
import { init, dispose } from 'candl-charts'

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

- `init(container, options?)` returns the chart, or `null` when there's no such element (in TypeScript, check for it or write `init('chart')!`). A second `init` on the same element returns the chart already there, as it is: options handed to it are not applied, and a console warning says so. `options` is everything in [Configuration](configuration.md).
- `dispose(chart | element | id)` removes the chart, stops its live updates and leaves the element as it was.
- `chart.setSymbol({ ticker, name?, exchange?, pricePrecision? })` / `getSymbol()`. The legend at the top left reads `name` (or `ticker`) · period · `exchange` (or `market`), then the open, high, low, close, change and volume of the bar under the crosshair (the latest bar otherwise). Any other fields you add are handed back to your loader.
- `chart.setPeriod({ span, type })` / `getPeriod()`. `type` is `second`, `minute`, `hour`, `day`, `week`, `month` or `year`.
- `chart.setDataLoader(loader)`.
- `chart.getDataList()`: the bars the chart holds, oldest first.
- `chart.setTheme('light' | 'dark')` / `getTheme()`.
- `chart.resize()`: only needed after the element was hidden and shown again.

### The data loader

| Function | When the chart calls it |
|---|---|
| `getBars({ type, timestamp, symbol, period, callback })` | `type: 'init'` for the first bars. `type: 'backward'` when the view nears the oldest bar, with that bar's `timestamp` (load bars before it), and `type: 'forward'` when it reaches the newest, with that bar's `timestamp` (load bars after it), each as long as your last answer said there are more that way. Answer with `callback(bars, more)`. |
| `subscribeBar({ symbol, period, callback })` | Optional. After the first load. Call `callback(bar)` for each live update: a bar with the newest bar's time replaces it, a later time starts a new bar. |
| `unsubscribeBar({ symbol, period })` | Optional. Before the symbol, period or loader changes, and on `dispose`. |

`more` is `true` when there are older bars to load (`false` or left out when there aren't), or `{ backward, forward }` to say each direction. ### When a load fails

If `getBars` throws or its promise rejects, the chart stays as it was, logs a warning, and tells you through its `error` event:

```ts
chart.on('error', ({ phase, error }) => {
  // phase: 'init', 'backward' or 'forward' (a load), 'subscribe' (the live updates), 'chunk' (a part of the library)
  showMessage(phase === 'init' ? 'The chart could not load its bars.' : 'More bars could not be loaded.')
})
chart.on('dataLoaded', ({ type, count, total }) => hideSpinner())
```

- A first load that fails leaves the chart empty. Calling `setDataLoader`, `setSymbol` or `setPeriod` again loads again.
- A page of older or newer bars that fails is asked for again after a wait: 1 second, then 2, 4 and so on up to 30, and at once when a page arrives.
- A `getBars` that never calls `callback` and never fails keeps that load open: no more pages are asked for until the symbol, period or loader changes.

Every event and what its handler gets is in the [API reference](api.md#events).

## Next

- [Configuration](configuration.md): every option `init` takes.
- [Indicators](indicators.md) and [drawing tools](drawing-tools.md).
- [API reference](api.md): every method on the chart.
