# Getting started

[← All docs](README.md)

Give the chart an element to live in. It fills the element and follows its size, so give the element a height.

```html
<div id="chart" style="height: 480px"></div>
```

```ts
import { init, dispose } from 'candl-charts'

const chart = init('chart') // an element id, or the element itself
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

- `init(container, options?)` returns the chart, or `null` when there's no such element. A second `init` on the same element returns the chart already there. `options` is everything in [Configuration](configuration.md).
- `dispose(chart | element | id)` removes the chart and stops its live updates.
- `chart.setSymbol({ ticker, name?, exchange?, pricePrecision?, volumePrecision? })` / `getSymbol()`. The legend at the top left reads `name` (or `ticker`) · period · `exchange` (or `market`), then the open, high, low, close, change and volume of the bar under the crosshair (the latest bar otherwise). Any other fields you add are handed back to your loader.
- `chart.setPeriod({ span, type })` / `getPeriod()`. `type` is `second`, `minute`, `hour`, `day`, `week`, `month` or `year`.
- `chart.setDataLoader(loader)`.
- `chart.getDataList()`: the bars the chart holds, oldest first.
- `chart.setTheme('light' | 'dark')` / `getTheme()`.
- `chart.resize()`: only needed after the element was hidden and shown again.

### The data loader

| Function | When the chart calls it |
|---|---|
| `getBars({ type, timestamp, symbol, period, callback })` | `type: 'init'` for the first bars. `type: 'backward'` when the view nears the oldest bar, with that bar's `timestamp` (load bars before it), as long as your last answer said there are more. Answer with `callback(bars, more)`. |
| `subscribeBar({ symbol, period, callback })` | Optional. After the first load. Call `callback(bar)` for each live update: a bar with the newest bar's time replaces it, a later time starts a new bar. |
| `unsubscribeBar({ symbol, period })` | Optional. Before the symbol, period or loader changes, and on `dispose`. |

`more` is `true` when there are older bars to load (`false` or left out when there aren't), or `{ backward, forward }` to say each direction. If `getBars` throws or its promise rejects, the chart logs it and stays as it was.

## Next

- [Configuration](configuration.md): every option `init` takes.
- [Indicators](indicators.md) and [drawing tools](drawing-tools.md).
- [API reference](api.md): every method on the chart.
