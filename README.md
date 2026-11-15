# candl-charts

Financial charts on canvas. Make a chart, tell it the symbol and period, give it a data loader, and it draws. Add any of 112 built-in indicators by name, or your own from a function.

## Setting up a chart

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
  styles: { candle: { type: 'candles' }, grid: { show: true } },
})

chart.createIndicator('VOL')
chart.createIndicator('MA', { params: { period: 20 } })
```

[Configuration](docs/configuration.md) lists every option, its default and the call that changes it later.

## Documentation

| Page | What's in it |
|---|---|
| [Getting started](docs/getting-started.md) | Making a chart, the symbol and period, and the data loader |
| [Configuration](docs/configuration.md) | Every option `init` takes, its default, and how to change it later |
| [Styles](docs/styles.md) | Colours, chart types, grid, axes, price marks, watermark, time zone; the light and dark defaults |
| [Buttons on the chart](docs/controls.md) | Zoom and scroll buttons, pane buttons, indicator row buttons, price axis buttons, and your own |
| [Indicators](docs/indicators.md) | Adding, hiding and removing indicators; indicators from your own function |
| [Built-in indicators](docs/built-in-indicators.md) | All 112, by category, with their names and inputs |
| [Drawing tools](docs/drawing-tools.md) | The 63 tools, the sidebar, the magnet, saving and restoring drawings |
| [What a page downloads](docs/loading.md) | The core (93 KB gzipped), what is fetched on first use, and `chart.ready()` |
| [API reference](docs/api.md) | Every export and every method, with what it returns |
| [Developing the package](docs/development.md) | Building, the tests, and the measurements |

## Develop

```sh
npm install
npm run dev            # the demo page, served from the source
npm test               # unit tests
npm run test:browser   # builds, then the browser tests
npm run build          # dist/: ES module with its chunks, UMD and type definitions
```

More in [Developing the package](docs/development.md).
