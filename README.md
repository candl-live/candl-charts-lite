# candl-charts

Financial charts on canvas. Make a chart, tell it the symbol and period, give it a data loader, and it draws.

```ts
import { init, dispose } from 'candl-charts'

const chart = init('chart') // an element id, or the element itself
chart.setSymbol({ ticker: 'TestSymbol' })
chart.setPeriod({ span: 1, type: 'day' })
chart.setDataLoader({
  getBars: ({ type, timestamp, symbol, period, callback }) => {
    callback([
      { timestamp: 1517846400000, open: 7424.6, high: 7511.3, low: 6032.3, close: 7310.1, volume: 224461 },
      // ...
    ])
  },
})

// later
dispose('chart')
```

## The data loader

| Function | When the chart calls it |
|---|---|
| `getBars({ type, timestamp, symbol, period, callback })` | `type: 'init'` once the symbol, period and loader are all set, and again whenever one changes. `type: 'backward'` when the view nears the oldest bar, with that bar's `timestamp`, if your last answer said there are more. Answer with `callback(bars, more)`. |
| `subscribeBar({ symbol, period, callback })` | Optional. After the first load; call `callback(bar)` for each live update. A bar with the newest time replaces it; a later time starts a new bar. |
| `unsubscribeBar({ symbol, period })` | Optional. Before the symbol, period or loader changes, and on `dispose`. |

`more` is `true` when there are older bars to load, or `{ backward, forward }` to say each direction.

## API

- `init(container, options?)` returns the chart, or `null` when there's no such container. `options.theme` is `'light'` (default) or `'dark'`.
- `dispose(chart | container | id)` removes a chart and stops its subscription.
- `chart.setSymbol(symbol)` / `getSymbol()`: `{ ticker, pricePrecision?, volumePrecision? }`.
- `chart.setPeriod(period)` / `getPeriod()`: `{ span, type }`, type one of `second`, `minute`, `hour`, `day`, `week`, `month`, `year`.
- `chart.setDataLoader(loader)`.
- `chart.getDataList()`: the bars held, oldest first.
- `chart.setTheme(theme)` / `getTheme()`.
- `chart.resize()`: the chart already follows its container's size; call this after hiding and showing it.

## Develop

```sh
npm install
npm run dev        # the demo page (demo/), served from the source
npm test
npm run build      # dist/: ES module, UMD and type definitions; after it, demo/index.html
                   # also opens from any static server (e.g. Live Server)
```
