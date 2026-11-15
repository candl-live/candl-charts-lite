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

- `init(container, options?)` returns the chart, or `null` when there's no such element. A second `init` on the same element returns the chart already there. `options.theme` is `'light'` (default) or `'dark'`.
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

## Chart options

Everything on the chart besides the bars can be set when the chart is made, and changed later. Every part is on by default.

```ts
const chart = init('chart', {
  theme: 'dark',
  legend: {                 // the legend at the top left; or true / false for all of it
    symbol: true, period: true, exchange: true,
    open: true, high: true, low: true, close: true, change: true, volume: true,
    indicators: true,       // each indicator's row: under the values, or at the top of its pane
    indicatorInputs: true,  // "RSI 14 close" rather than "RSI"
    indicatorValues: true,
  },
  crosshair: {              // or true / false for all of it
    horizontalLine: true, verticalLine: true, priceLabel: true, timeLabel: true,
  },
  barDetails: true,         // hold the mouse on a bar for its details in a card
  controls: {               // the hover buttons (see Hover buttons)
    main: { show: 'hover', buttons: ['zoomOut', 'zoomIn', 'scrollLeft', 'scrollRight', 'reset'] },
    pane: { show: 'hover', buttons: ['moveUp', 'moveDown', 'remove', 'collapse', 'maximize'] },
    indicator: { show: 'hover', buttons: ['visibility', 'remove'] },
    priceAxis: { show: 'hover', buttons: ['auto', 'log'] },
  },
  styles: { /* see Styles */ },
})

chart.setLegend({ volume: false })        // what you leave out stays as it is
chart.setCrosshair({ horizontalLine: false })
chart.setBarDetails(false)
chart.setControls({ pane: false })
chart.getLegend()                          // every part, true or false
chart.getCrosshair()
```

The crosshair follows the pointer freely; with the drawing magnet on (`drawings.magnet`, or the sidebar's magnet button) it snaps to the bar's wick and its nearest open, high, low or close, and its price label shows that exact price. The legend's title reads the symbol's `name` (or `ticker`), the period and its `exchange` (or `market`). A key the chart doesn't know is named in a console warning. The crosshair's colour, width and line style are set in `setStyles`.

## Indicators

```ts
const vol = chart.createIndicator('VOL')                       // in its own pane
const ma = chart.createIndicator('MA', { params: { period: 20 } }) // over the price
chart.createIndicator('RSI', { pane: 'main' })                   // move a pane indicator over the price

chart.getIndicators()   // [{ id, name, params, pane, visible }, ...]
chart.setIndicatorVisible(ma, false)  // hide it (its legend row stays, dimmed); true shows it again
chart.removeIndicator(vol)
```

- `chart.createIndicator(name, { params?, pane? })` adds a built-in by name (any case, see the list below) or a custom indicator by the name you gave it. It returns the indicator's id, or `null` (with a console warning) when no indicator has that name. `params` changes any of its inputs; an input it doesn't have is reported in the console. `pane` is `'main'` (over the price) or `'separate'` (its own pane below); by default each indicator goes where it belongs.
- `chart.setIndicatorVisible(id, visible)` hides or shows it; a hidden indicator keeps its row in the legend, dimmed.
- `chart.removeIndicator(id)` takes it off and returns whether it was there.
- Hovering an indicator's row in the legend shows an eye (hide or show) and a bin (remove) after it; see Hover buttons.
- `chart.getIndicators()` lists the chart's indicators in the order they were added.
- `getSupportedIndicators()` (imported from the package) returns the list below as data.

Indicators run in a background worker, so a chart with many of them stays smooth. They recalculate at once when bars load, and at most once a second on live updates. A `source` input picks the price an indicator reads: `0` close, `1` open, `2` high, `3` low, `4` (high + low) / 2, `5` (high + low + close) / 3, `6` (open + high + low + close) / 4.

### Custom indicators

```ts
// One line: the midpoint of each bar, averaged over `length` bars, drawn over the price.
chart.createCustomIndicator('MID', (bars, { length }) => {
  const mid = bars.map((bar) => (bar.high + bar.low) / 2)
  return mid.map((_, i) => (i + 1 < length ? null : mid.slice(i + 1 - length, i + 1).reduce((a, b) => a + b) / length))
}, { pane: 'main', params: { length: 10 } })

// Several lines: return an object of arrays, one per line.
chart.createCustomIndicator('RANGE', (bars) => ({
  high: bars.map((bar) => bar.high),
  low: bars.map((bar) => bar.low),
}), { colors: ['#26a69a', '#ef5350'] })
```

`chart.createCustomIndicator(name, calc, options?)` defines the indicator and adds it to this chart, returning its id. Other charts can then add it with `createIndicator(name)`; defining the same name again replaces the function everywhere it's shown.

- `calc(bars, params)` gets every bar the chart holds, oldest first (`{ timestamp, open, high, low, close, volume }`), and the inputs. It returns one value per bar, or `{ lineName: values }` for several lines. `null` (or anything that isn't a number) leaves a gap; a short array leaves the rest empty, a long one is cut. It runs again whenever the bars change.
- `options.pane`: `'separate'` (default) or `'main'`.
- `options.params`: the inputs and their defaults; `createIndicator(name, { params })` can change them.
- `options.colors`: line colours, in order.
- `options.range`: fix the pane's scale, e.g. `[0, 100]`.

The name can't be a built-in's. If `calc` throws, that indicator is skipped (the error is logged) and the rest of the chart carries on. This part of the API is new and may still change.

## Drawing tools

63 drawing tools: lines, channels and pitchforks, Fibonacci and Gann tools, chart patterns and Elliott waves, positions and ranges, shapes and markers. Arm one from code; the next clicks on the chart place it.

```ts
const chart = init('chart', {
  drawings: {
    toolbar: true,             // the drawing sidebar down the chart's left edge
    tools: ['trend-line', 'horizontal-line', 'fibonacci-retracement', 'rectangle'], // which may be used; default all
    magnet: 'weak',            // points (and the crosshair) snap to the nearest open, high, low or close: 'off' (default), 'weak' or 'strong'
    keyboard: true,            // Escape, Delete, Enter, Ctrl/Cmd+Z and +Shift+Z (or +Y) while the chart has focus
    onToolChange: (tool) => {},   // a tool was armed, or went back to null after a drawing was placed
    onChange: () => save(chart.exportDrawings()),  // the drawings changed
  },
})

chart.setDrawingTool('trend-line')   // the next clicks draw a trend line; null puts the pointer back
chart.getDrawingTool()               // 'trend-line', or null
chart.getDrawings()                  // [{ id, type, name, visible, locked }, ...]
chart.setDrawingVisible(id, false)
chart.setDrawingLocked(id, true)
chart.removeDrawing(id)
chart.clearDrawings()
chart.undoDrawing(); chart.redoDrawing()

const saved = chart.exportDrawings()  // JSON: keep it wherever you like
chart.importDrawings(saved)           // and give it back later
```

- `toolbar: true` puts a drawing sidebar down the chart's left edge (the chart draws to its right): the pointer, a button for each group of tools showing the last one used from it (click it to arm that tool; click it again, or its corner mark, for the group's list), measure, then the magnet and lock, hide and remove all. It shows only the tools in `tools`, and follows the theme.
- A tool is placed by a press and a drag, by a click for each point, or freehand, as `getSupportedDrawingTools()` says for each (`placement`). An open-ended one (a path, a polyline) finishes on a double-click or Enter.
- Once placed, a drawing is selected: drag it or its handles to move it, press Delete to remove it. Clicking a drawing selects it.
- Drawings can go on indicator panes too, against the pane's own scale.
- Each symbol keeps its own drawings, by its `ticker`. They're kept in memory for the page's life (two charts on the same ticker share them); `exportDrawings` and `importDrawings` are how a host saves them.
- Not there yet: text tools (text, notes, callouts and the like need a text editor), a style panel for a drawing, and creating a drawing from points in code.

| Group | Tools |
|---|---|
| Lines (17) | `trend-line`, `parallel-channel`, `vertical-line`, `horizontal-line`, `ray`, `extended-line`, `horizontal-ray`, `info-line`, `cross-line`, `trend-angle`, `disjoint-channel`, `flat-channel`, `regression-channel`, `pitchfork`, `schiff-pitchfork`, `modified-schiff-pitchfork`, `inside-pitchfork` |
| Fibonacci (10) | `fibonacci-retracement`, `fibonacci-extension`, `fibonacci-time-zones`, `gann-fan`, `gann-box`, `fibonacci-speed-fan`, `fibonacci-channel`, `fibonacci-circle`, `fibonacci-time-extension`, `fibonacci-wedge` |
| Patterns (11) | `elliott-impulse`, `elliott-corrective`, `elliott-triangle`, `elliott-double-combo`, `elliott-triple-combo`, `abcd-pattern`, `xabcd-pattern`, `cypher-pattern`, `head-and-shoulders`, `three-drives`, `triangle-pattern` |
| Positions (9) | `long-position`, `short-position`, `price-range`, `date-range`, `date-price-range`, `sigma-tape`, `forecast`, `bars-pattern`, `ghost-feed` |
| Smart (3) | `anchored-vwap`, `smart-level`, `volume-xray` |
| Shapes (10) | `rectangle`, `rotated-rectangle`, `ellipse`, `circle`, `triangle`, `arc`, `curve`, `polyline`, `arrow-line`, `brush` |
| Annotations (3) | `price-label`, `arrow-marker-up`, `arrow-marker-down` |

## Styles

`chart.setStyles(styles)` changes how the chart looks; pass any part of the object below, and what you leave out stays as it is. `chart.getStyles()` returns all of it, and `init('chart', { styles })` sets it from the start. A colour of `null` means the theme's own.

```ts
chart.setStyles({
  grid: {
    show: true,
    horizontal: { show: true, color: '#EDEDED', style: 'dashed' },
    vertical: { show: false },
  },
  candle: {
    type: 'candles',
    bar: {
      compareRule: 'current_open',      // or 'previous_close'
      upColor: '#2DC08E', downColor: '#F92855',
      upBorderColor: null, downBorderColor: null,   // null: the body's colour
      upWickColor: '#2DC08E', downWickColor: '#F92855',
      showBody: true, showBorder: true, showWick: true,
      thin: false,                      // 1 px OHLC bars
    },
    area: {                             // Line, Area and Step charts
      lineSize: 2, lineColor: '#1677FF',
      backgroundColor: [{ offset: 0, color: 'rgba(22, 119, 255, 0.02)' }, { offset: 1, color: 'rgba(22, 119, 255, 0.3)' }],
    },
    tooltip: {                          // the legend at the top left
      showRule: 'always',               // or 'none'
      title: { show: true },            // name (or ticker) · period · exchange
      values: { show: true },           // O H L C
      change: { show: true },
      volume: { show: true },
    },
    priceMark: {
      show: true,                       // false hides every mark below
      high: { show: true }, low: { show: true }, highLowLines: false,
      last: {
        show: true,
        line: { show: true, style: 'dashed', size: 1, color: null },
        text: { show: true },
        countdown: false,               // time left in the current bar
      },
    },
  },
  indicator: { lastValueMark: { show: true } },
  xAxis: { tickText: { color: '#76808F', size: 12 }, axisLine: { color: '#888888' } },
  yAxis: { tickText: { color: '#76808F', size: 12 }, axisLine: { color: '#888888' } },
  separator: { color: '#888888' },
  crosshair: {
    show: true,
    horizontal: { line: { style: 'dashed', size: 1, color: '#888888' } },
    vertical: { line: { style: 'dashed', size: 1, color: '#888888' } },
  },
  background: { color: '#ffffff', gradientTo: null },   // gradientTo: a top-to-bottom gradient
  watermark: { show: false, text: '', symbol: true, period: true, color: null, opacity: 0.06, size: 'large', position: 'center' },
  margins: { top: 7, bottom: 7, right: 4 },             // top/bottom: percent of the height (0-25); right: bars (0-100)
  timezone: 'Etc/UTC',                                   // or 'local', or e.g. 'Europe/London'
  dateFormat: 'dd MMM \'yy',
  hour12: false,
})
```

- `candle.type` is one of `candles`, `hollow`, `volcandles`, `heikin`, `bars`, `hlcbars`, `highlow`, `line`, `linemarkers`, `step`, `area`, `hlcarea`, `baseline`, `columns`, `renko`, `kagi`, `linebreak`, `pnf` or `range` (`candle_solid`, `candle_stroke` and `ohlc` work too). On `renko`, `kagi`, `linebreak`, `pnf` and `range`, which are built from price moves rather than time, indicators are switched off.
- `dateFormat` is one of `QQ 'yy`, `QQ yyyy`, `dd MMM 'yy`, `MMM 'yy`, `MMM dd, yyyy`, `MMM yyyy`, `MMM dd`, `dd MMM`, `yyyy-MM-dd`, `yy-MM-dd`, `yy/MM/dd`, `yyyy/MM/dd`, `dd-MM-yyyy`, `dd-MM-yy`, `dd/MM/yy`, `dd/MM/yyyy`, `MM/dd/yy` or `MM/dd/yyyy`.
- Line styles are `solid`, `dashed` or `dotted`. The crosshair's horizontal and vertical lines share one style; so do the two axes' text and lines.
- A value that can't be used (a colour that isn't one, a size out of range) keeps the current value, with a console warning. A style the chart doesn't have yet (tooltip positions, fonts, paddings, dash patterns, drawing-tool styles) is named in a console warning and the rest still applies.

### Light and dark defaults

A chart starts with the light or dark defaults, by its theme (`init('chart', { theme: 'dark' })` or `chart.setTheme('dark')`). A colour you leave as `null` follows the theme when it changes; a colour you set stays. `getDefaultStyles('light')` and `getDefaultStyles('dark')` (imported from the package) return each set with its colours written out, to start your own from:

```ts
import { getDefaultStyles } from 'candl-charts'

const mine = getDefaultStyles('dark')
mine.candle.bar.upColor = '#26a69a'
mine.background.color = '#101418'
chart.setStyles(mine)
```

Colours can be written as hex (`#rgb`, `#rrggbb`, `#rrggbbaa`), `rgb()`, `rgba()`, `hsl()`, `hsla()` or a CSS colour name.

| Style | Light | Dark |
|---|---|---|
| `grid.show` | `true` | same |
| `grid.horizontal.show` | `true` | same |
| `grid.horizontal.color` | `"rgba(90, 100, 160, 0.08)"` | `"rgba(255, 255, 255, 0.14)"` |
| `grid.horizontal.style` | `"dotted"` | same |
| `grid.vertical.show` | `true` | same |
| `grid.vertical.color` | `"rgba(90, 100, 160, 0.08)"` | `"rgba(255, 255, 255, 0.14)"` |
| `grid.vertical.style` | `"dotted"` | same |
| `candle.type` | `"candles"` | same |
| `candle.bar.compareRule` | `"current_open"` | same |
| `candle.bar.upColor` | `"#089981"` | same |
| `candle.bar.downColor` | `"#F23645"` | same |
| `candle.bar.upBorderColor` | `"#089981"` | same |
| `candle.bar.downBorderColor` | `"#F23645"` | same |
| `candle.bar.upWickColor` | `"#089981"` | same |
| `candle.bar.downWickColor` | `"#F23645"` | same |
| `candle.bar.showBody` | `true` | same |
| `candle.bar.showBorder` | `true` | same |
| `candle.bar.showWick` | `true` | same |
| `candle.bar.thin` | `true` | same |
| `candle.area.lineSize` | `2` | same |
| `candle.area.lineColor` | `"#7C3AED"` | same |
| `candle.area.backgroundColor` | `[{"offset":0,"color":"rgba(124, 58, 237, 0.02)"},{"offset":1,"color":"rgba(124, 58, 237, 0.38)"}]` | same |
| `candle.priceMark.show` | `true` | same |
| `candle.priceMark.high.show` | `false` | same |
| `candle.priceMark.low.show` | `false` | same |
| `candle.priceMark.highLowLines` | `false` | same |
| `candle.priceMark.last.show` | `true` | same |
| `candle.priceMark.last.line.show` | `true` | same |
| `candle.priceMark.last.line.style` | `"dotted"` | same |
| `candle.priceMark.last.line.size` | `1` | same |
| `candle.priceMark.last.line.color` | `null` | same |
| `candle.priceMark.last.text.show` | `true` | same |
| `candle.priceMark.last.countdown` | `false` | same |
| `indicator.lastValueMark.show` | `true` | same |
| `xAxis.tickText.color` | `"#0F0F0F"` | `"#D2D5E0"` |
| `xAxis.tickText.size` | `11` | same |
| `xAxis.axisLine.color` | `"rgba(74, 84, 140, 0.3)"` | `"rgba(255, 255, 255, 0.16)"` |
| `yAxis.tickText.color` | `"#0F0F0F"` | `"#D2D5E0"` |
| `yAxis.tickText.size` | `11` | same |
| `yAxis.axisLine.color` | `"rgba(74, 84, 140, 0.3)"` | `"rgba(255, 255, 255, 0.16)"` |
| `separator.color` | `"rgba(74, 84, 140, 0.3)"` | `"rgba(255, 255, 255, 0.16)"` |
| `crosshair.show` | `true` | same |
| `crosshair.horizontal.line.style` | `"dashed"` | same |
| `crosshair.horizontal.line.size` | `1` | same |
| `crosshair.horizontal.line.color` | `"rgba(105, 109, 120, 0.9)"` | `"rgba(149, 152, 161, 0.9)"` |
| `crosshair.vertical.line.style` | `"dashed"` | same |
| `crosshair.vertical.line.size` | `1` | same |
| `crosshair.vertical.line.color` | `"rgba(105, 109, 120, 0.9)"` | `"rgba(149, 152, 161, 0.9)"` |
| `background.color` | `"#FFFFFF"` | `"#0F0F0F"` |
| `background.gradientTo` | `null` | same |
| `watermark.show` | `false` | same |
| `watermark.text` | `""` | same |
| `watermark.symbol` | `true` | same |
| `watermark.period` | `true` | same |
| `watermark.color` | `"#0F0F0F"` | `"#FAFBFF"` |
| `watermark.opacity` | `0.12` | same |
| `watermark.size` | `"medium"` | same |
| `watermark.position` | `"center"` | same |
| `margins.top` | `7` | same |
| `margins.bottom` | `7` | same |
| `margins.right` | `4` | same |
| `timezone` | `"Etc/UTC"` | same |
| `dateFormat` | `"dd MMM 'yy"` | same |
| `hour12` | `false` | same |

`candle.priceMark.last.line.color` is `null` in both: the last price's line takes the last bar's colour.

## Hover buttons

Moving the pointer near the bottom middle of the chart shows zoom out, zoom in, scroll left, scroll right and reset. Moving it over an indicator pane shows that pane's move up, move down, remove, collapse and maximize buttons, at its top right. Both sets can be set when the chart is made, or changed later:

```ts
const chart = init('chart', {
  controls: {
    main: { show: 'hover', buttons: ['zoomOut', 'zoomIn', 'reset'] },
    pane: { show: 'always', buttons: ['remove', 'maximize'] },
  },
})

// later: your own buttons among the built-in ones, or none at all
chart.setControls({
  main: {
    buttons: ['zoomIn', 'zoomOut', {
      title: 'Dark theme',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
      onClick: ({ chart }) => chart.setTheme('dark'),
    }],
  },
  pane: false,
})
```

- `indicator`: the buttons after each indicator's row in the legend, while the pointer is on the row: `visibility` (hide or show) and `remove`.
- `main`, `pane` and `indicator` each take `show` (`'hover'`, the default, `'always'` or `'never'`) and `buttons` (in the order given). `false` hides the group.
- Built-in main buttons: `zoomOut`, `zoomIn`, `scrollLeft`, `scrollRight`, `reset`. Built-in pane buttons: `moveUp`, `moveDown`, `remove`, `collapse`, `maximize`. Built-in indicator buttons: `visibility`, `remove`.
- A button of your own is `{ icon, title, onClick }`. `icon` is SVG markup drawn in the buttons' colour (`currentColor`) and inserted as it is, so only pass markup you wrote. `onClick` gets `{ chart }` on the main bar and `{ chart, indicatorId }` on a pane or an indicator's row.
- In `setControls`, a group you leave out stays as it was. Touch screens don't show hover buttons; `'always'` ones still show.
- `priceAxis`: the buttons at the foot of the price axis. `auto` fits the price scale to the bars in view again (it is lit while the scale fits on its own and goes out once you drag or zoom the axis), `log` switches the scale between linear and logarithmic, and `percent` (off by default) shows prices as a percentage of the first bar in view. Its `show` defaults to `'hover'`: the buttons show only while the pointer is over the price axis. `'always'` keeps them in view, and `false` or `'never'` hides them.
- Holding the mouse on a bar for half a second (without moving) shows its details in a card beside the pointer: open, high, low, close, change, range and volume, or on a volume bar its volume and change from the bar before. Moving away, clicking or scrolling closes it. `controls: { barDetails: false }` (or `setControls({ barDetails: false })`) turns it off.

## Built-in indicators

### Moving averages (17)

| Name | Indicator | Draws | Inputs (defaults) |
|---|---|---|---|
| `ALMA` | Arnaud Legoux Moving Average | over the price | `length` 9, `offset` 0.85, `sigma` 6 |
| `DEMA` | Double EMA | over the price | `length` 9, `source` 0 |
| `EMA` | Exponential Moving Average | over the price | `period` 9, `source` 0, `offset` 0, `maType` 0, `maLength` 14, `bbMult` 2 |
| `HMA` | Hull Moving Average | over the price | `period` 9, `source` 0 |
| `KAMA` | Kaufman Adaptive Moving Average | over the price | `source` 0, `length` 10, `fast` 2, `slow` 30 |
| `LSMA` | Least Squares Moving Average | over the price | `length` 25, `offset` 0, `source` 0 |
| `MA2LINECROSS` | MovingAvg2Line Cross | over the price | `fastLength` 9, `slowLength` 18 |
| `MACROSS` | MA Cross | over the price | `shortLength` 9, `longLength` 21 |
| `MARIBBON` | Moving Average Ribbon | over the price | `ma1Show` 1, `ma1Type` 0, `ma1Source` 0, `ma1Length` 20, `ma2Show` 1, `ma2Type` 0, `ma2Source` 0, `ma2Length` 50, `ma3Show` 1, `ma3Type` 0, `ma3Source` 0, `ma3Length` 100, `ma4Show` 1, `ma4Type` 0, `ma4Source` 0, `ma4Length` 200 |
| `MAVGCROSS` | MovingAvg Cross | over the price | `length` 9, `confirmBars` 1 |
| `MCGINLEY` | McGinley Dynamic | over the price | `length` 14, `source` 0 |
| `SMA`, `MA` | Simple Moving Average | over the price | `period` 9, `source` 0, `offset` 0, `maType` 0, `maLength` 14, `bbMult` 2 |
| `SMMA` | Smoothed Moving Average | over the price | `length` 7, `source` 0 |
| `TEMA` | Triple EMA | over the price | `length` 9, `source` 0 |
| `TWAP` | Time Weighted Average Price | over the price | `anchor` 0, `source` 6, `offset` 0 |
| `VWMA` | Volume Weighted Moving Average | over the price | `length` 20, `source` 0, `offset` 0 |
| `WMA` | Weighted Moving Average | over the price | `period` 9, `source` 0, `offset` 0 |

### Bands & channels (6)

| Name | Indicator | Draws | Inputs (defaults) |
|---|---|---|---|
| `BOLL`, `BB`, `BOLLINGER` | Bollinger Bands | over the price | `period` 20, `maType` 0, `source` 0, `stdDev` 2, `offset` 0 |
| `DONCHIAN` | Donchian Channels | over the price | `period` 20, `offset` 0 |
| `ENVELOPE` | Envelope | over the price | `length` 20, `percent` 10, `source` 0, `exponential` 0 |
| `KELTNER` | Keltner Channels | over the price | `period` 20, `mult` 2, `source` 0, `useExp` 1, `bandsStyle` 0, `atrLength` 10 |
| `LINREGCHANNEL` | Linear Regression Channel | over the price | `count` 100, `source` 0, `useUpperDev` 1, `upperDev` 2, `useLowerDev` 1, `lowerDev` 2, `showPearson` 1, `extendLeft` 0, `extendRight` 1 |
| `MEDIAN` | Median | over the price | `source` 4, `length` 3, `atrLength` 14, `mult` 2 |

### Trend (15)

| Name | Indicator | Draws | Inputs (defaults) |
|---|---|---|---|
| `ADX` | Average Directional Index | own pane | `adxLength` 14, `period` 14 |
| `ALLIGATOR` | Williams Alligator | over the price | `jawLength` 13, `teethLength` 8, `lipsLength` 5, `jawOffset` 8, `teethOffset` 5, `lipsOffset` 3 |
| `AROON` | Aroon | own pane | `length` 14 |
| `AROONOSC` | Aroon Oscillator | own pane | `length` 14 |
| `BBTREND` | BBTrend | own pane | `short` 20, `long` 50, `mult` 2 |
| `CHANDEKROLL` | Chande Kroll Stop | over the price | `p` 10, `x` 1, `q` 9 |
| `CHANDELIER` | Chandelier Exit | over the price | `length` 22, `atrLength` 22, `mult` 3 |
| `CHOPZONE` | Chop Zone | own pane | — |
| `DMI` | Directional Movement Index | own pane | `adxLength` 14, `diLength` 14 |
| `ICHIMOKU` | Ichimoku Cloud | over the price | `conversion` 9, `base` 26, `spanB` 52, `displacement` 26 |
| `POWERLAW` | Power-Law Model | over the price | `intercept` -17.016, `slope` 5.845, `supportMult` 0.42, `resistanceMult` 4, `projection` 500 |
| `PSAR` | Parabolic SAR | over the price | `start` 0.02, `increment` 0.02, `maximum` 0.2 |
| `SUPERTREND` | Supertrend | over the price | `period` 10, `mult` 3 |
| `TRENDSTRENGTH` | Trend Strength Index | own pane | `length` 14 |
| `VORTEX` | Vortex Indicator | own pane | `length` 14 |

### Oscillators (33)

| Name | Indicator | Draws | Inputs (defaults) |
|---|---|---|---|
| `ADRBARS` | Advance/Decline Ratio (Bars) | own pane | `length` 9 |
| `AO` | Awesome Oscillator | own pane | `fast` 5, `slow` 34 |
| `BOP` | Balance of Power | own pane | — |
| `BULLBEAR` | Bull Bear Power | own pane | `length` 13 |
| `CCI` | Commodity Channel Index | own pane | `period` 20, `source` 5, `maType` 1, `maLength` 14, `bbMult` 2 |
| `CMO` | Chande Momentum Oscillator | own pane | `length` 9, `source` 0 |
| `CONNORSRSI` | Connors RSI | own pane | `rsiLength` 3, `streakLength` 2, `rocLength` 100, `source` 0 |
| `COPPOCK` | Coppock Curve | own pane | `wmaLength` 10, `longRoc` 14, `shortRoc` 11, `source` 0 |
| `DPO` | Detrended Price Oscillator | own pane | `period` 21, `centered` 0 |
| `FISHER` | Fisher Transform | own pane | `length` 9 |
| `KST` | Know Sure Thing | own pane | `roc1` 10, `roc2` 15, `roc3` 20, `roc4` 30, `sma1` 10, `sma2` 10, `sma3` 10, `sma4` 15, `signal` 9 |
| `MACD` | MACD | own pane | `source` 0, `fast` 12, `slow` 26, `signal` 9, `oscType` 0, `sigType` 0 |
| `MOMENTUM` | Momentum | own pane | `length` 10, `source` 0 |
| `PMO` | Price Momentum Oscillator | own pane | `source` 0, `first` 35, `second` 20, `signal` 10 |
| `PPO` | Percentage Price Oscillator | own pane | `source` 0, `fast` 12, `slow` 26, `signal` 9, `oscType` 0, `sigType` 0 |
| `PRINGS` | Pring's Special K | own pane | `source` 0, `length1` 100, `length2` 100 |
| `RCI` | Rank Correlation Index | own pane | `source` 0, `length` 10, `maType` 1, `maLength` 14, `bbMult` 2 |
| `RCIRIBBON` | RCI Ribbon | own pane | `source` 0, `short` 10, `middle` 30, `long` 50 |
| `ROC` | Rate of Change | own pane | `period` 9, `source` 0 |
| `RSI` | Relative Strength Index | own pane | `period` 14, `source` 0, `calculateDivergence` 0, `maType` 1, `maLength` 14, `bbMult` 2 |
| `RSIDIVERGENCE` | RSI Divergence Indicator | own pane | `period` 14, `source` 0, `lookbackRight` 5, `lookbackLeft` 5, `rangeUpper` 60, `rangeLower` 5, `plotBull` 1, `plotHiddenBull` 0, `plotBear` 1, `plotHiddenBear` 0 |
| `RVGI` | Relative Vigor Index | own pane | `length` 10, `offset` 0 |
| `SMI` | Stochastic Momentum Index | own pane | `kLength` 10, `dLength` 3, `emaLength` 3 |
| `SMII` | SMI Ergodic Indicator | own pane | `long` 20, `short` 5, `signal` 5 |
| `SMIO` | SMI Ergodic Oscillator | own pane | `long` 20, `short` 5, `signal` 5 |
| `STOCH`, `STOCHASTIC` | Stochastic Oscillator | own pane | `kPeriod` 14, `smooth` 1, `dPeriod` 3 |
| `STOCHRSI` | Stochastic RSI | own pane | `smoothK` 3, `smoothD` 3, `rsiLength` 14, `stochLength` 14, `source` 0 |
| `TECHRATINGS` | Technical Ratings | own pane | `ratingSignal` 2 |
| `TRIX` | TRIX | own pane | `length` 18 |
| `TSI` | True Strength Index | own pane | `long` 25, `short` 13, `signal` 13 |
| `UO` | Ultimate Oscillator | own pane | `fast` 7, `middle` 14, `slow` 28 |
| `WOODIESCCI` | Woodies CCI | own pane | `turbo` 6, `length` 14 |
| `WR`, `WILLIAMSR` | Williams %R | own pane | `period` 14, `source` 0 |

### Volume (19)

| Name | Indicator | Draws | Inputs (defaults) |
|---|---|---|---|
| `ADL` | Accumulation/Distribution | own pane | — |
| `CHAIKINOSC` | Chaikin Oscillator | own pane | `fast` 3, `slow` 10 |
| `CMF` | Chaikin Money Flow | own pane | `length` 20 |
| `CVD` | Cumulative Volume Delta | own pane | `anchor` 0, `deltaFrom` 0 |
| `EFI` | Elder Force Index | own pane | `length` 13 |
| `EOM` | Ease of Movement | own pane | `length` 14, `divisor` 10000 |
| `KLINGER` | Klinger Oscillator | own pane | `fast` 34, `slow` 55, `signal` 13 |
| `MFI` | Money Flow Index | own pane | `period` 14 |
| `NETVOLUME` | Net Volume | own pane | `deltaFrom` 0 |
| `NVI` | Negative Volume Index | own pane | `emaLength` 255 |
| `OBV` | On-Balance Volume | own pane | `maType` 0, `maLength` 14, `bbMult` 2 |
| `PVI` | Positive Volume Index | own pane | `emaLength` 255 |
| `PVO` | Percentage Volume Oscillator | own pane | `short` 12, `long` 26, `signal` 9, `oscType` 0, `sigType` 0 |
| `PVT` | Price Volume Trend | own pane | — |
| `UPDOWNVOLUME` | Up/Down Volume | own pane | `deltaFrom` 0 |
| `VOL`, `VOLUME` | Volume | own pane | — |
| `VOL24H` | 24-hour Volume | own pane | `unit` 0, `source` 0 |
| `VOLUMEDELTA` | Volume Delta | own pane | `deltaFrom` 0 |
| `VWAP` | Volume Weighted Average Price | over the price | `hideOnDWM` 0, `anchor` 0, `source` 5, `offset` 0, `calcMode` 0, `showBand1` 1, `bandMult1` 1, `showBand2` 0, `bandMult2` 2, `showBand3` 0, `bandMult3` 3 |

### Volatility (10)

| Name | Indicator | Draws | Inputs (defaults) |
|---|---|---|---|
| `ADR` | Average Daily Range | own pane | `length` 14 |
| `ATR` | Average True Range | own pane | `period` 14, `smoothing` 0 |
| `BBPERCENTB` | Bollinger Bands %b | own pane | `length` 20, `source` 0, `mult` 2 |
| `BBW` | Bollinger BandWidth | own pane | `length` 20, `source` 0, `mult` 2, `expansion` 125, `contraction` 125 |
| `CHOP` | Choppiness Index | own pane | `length` 14, `offset` 0 |
| `HV` | Historical Volatility | own pane | `length` 10 |
| `MASSINDEX` | Mass Index | own pane | `length` 10 |
| `RVI` | Relative Volatility Index | own pane | `length` 10, `offset` 0, `maType` 1, `maLength` 14, `bbMult` 2 |
| `ULCER` | Ulcer Index | own pane | `source` 0, `length` 14 |
| `VOLSTOP` | Volatility Stop | over the price | `length` 20, `source` 0, `factor` 2 |

### Structure (11)

| Name | Indicator | Draws | Inputs (defaults) |
|---|---|---|---|
| `AUTOFIB` | Auto Fib Retracement | over the price | `deviation` 3, `depth` 10, `reverse` 0, `extendLeft` 0, `extendRight` 1, `showPrices` 1, `showLevels` 1, `levelsFormat` 0, `labelsPosition` 0, `bgTransparency` 85, `neg0650` 0, `neg0650v` -0.65, `neg0618` 0, `neg0618v` -0.618, `neg0382` 0, `neg0382v` -0.382, `neg0236` 0, `neg0236v` -0.236, `l0` 1, `l0v` 0, `l0236` 1, `l0236v` 0.236, `l0382` 1, `l0382v` 0.382, `l05` 1, `l05v` 0.5, `l0618` 1, `l0618v` 0.618, `l065` 0, `l065v` 0.65, `l0786` 1, `l0786v` 0.786, `l1` 1, `l1v` 1, `l1272` 0, `l1272v` 1.272, `l1414` 0, `l1414v` 1.414, `l1618` 1, `l1618v` 1.618, `l165` 0, `l165v` 1.65, `l2618` 1, `l2618v` 2.618, `l265` 0, `l265v` 2.65, `l3618` 1, `l3618v` 3.618, `l365` 0, `l365v` 3.65, `l4236` 1, `l4236v` 4.236, `l4618` 0, `l4618v` 4.618 |
| `AUTOFIBEXT` | Auto Fib Extension | over the price | `depth` 10, `reverse` 0, `extendLeft` 0, `extendRight` 1, `showPrices` 1, `showLevels` 1, `levelsFormat` 0, `labelsPosition` 0, `bgTransparency` 85, `neg0650` 0, `neg0650v` -0.65, `neg0618` 0, `neg0618v` -0.618, `neg0382` 0, `neg0382v` -0.382, `neg0236` 0, `neg0236v` -0.236, `l0` 1, `l0v` 0, `l0236` 1, `l0236v` 0.236, `l0382` 1, `l0382v` 0.382, `l05` 1, `l05v` 0.5, `l0618` 1, `l0618v` 0.618, `l065` 0, `l065v` 0.65, `l0786` 1, `l0786v` 0.786, `l1` 1, `l1v` 1, `l1272` 0, `l1272v` 1.272, `l1414` 0, `l1414v` 1.414, `l1618` 1, `l1618v` 1.618, `l165` 0, `l165v` 1.65, `l2618` 1, `l2618v` 2.618, `l265` 0, `l265v` 2.65, `l3618` 1, `l3618v` 3.618, `l365` 0, `l365v` 3.65, `l4236` 1, `l4236v` 4.236, `l4618` 0, `l4618v` 4.618 |
| `AUTOPITCHFORK` | Auto Pitchfork | over the price | `depth` 10, `type` 0, `extendLeft` 0, `medianWidth` 1, `medianStyle` 2, `l025` 0, `l025v` 0.25, `l0382` 0, `l0382v` 0.382, `l05` 1, `l05v` 0.5, `l0618` 0, `l0618v` 0.618, `l075` 0, `l075v` 0.75, `l1` 1, `l1v` 1, `l15` 0, `l15v` 1.5, `l175` 0, `l175v` 1.75, `l2` 0, `l2v` 2 |
| `FRACTAL` | Williams Fractal | over the price | `periods` 2 |
| `GAPS` | Gaps | over the price | `closePartially` 0, `maxGaps` 15, `minDeviation` 30, `limitLength` 0, `maxLength` 300 |
| `GHOSTPIVOTS` | Ghost Pivots | over the price | `show4h` 1, `showDay` 1, `showWeek` 1, `showMonth` 1 |
| `MTPC` | Multi-Time Period Charts | over the price | `autoTimeframe` 1, `timeframe` 5, `calculation` 0, `heikinAshi` 0 |
| `PIVOTPOINTS` | Pivot Points Standard | over the price | `type` 0, `timeframe` 0, `pivotsBack` 15, `dailyBased` 1, `showLabels` 1, `showPrices` 1, `labelsPosition` 0, `lineWidth` 1, `showP` 1, `showR1` 1, `showS1` 1, `showR2` 1, `showS2` 1, `showR3` 1, `showS3` 1, `showR4` 1, `showS4` 1, `showR5` 1, `showS5` 1 |
| `PIVOTSHL` | Pivot Points High Low | over the price | `leftHigh` 10, `rightHigh` 10, `leftLow` 10, `rightLow` 10 |
| `TRADINGSESSIONS` | Trading Sessions | over the price | `showNames` 1, `showOC` 1, `showRange` 1, `showAverage` 1, `tokyo` 1, `tokyoStart` 900, `tokyoEnd` 1500, `london` 1, `londonStart` 830, `londonEnd` 1630, `newYork` 1, `newYorkStart` 930, `newYorkEnd` 1600 |
| `ZIGZAG` | Zig Zag | over the price | `deviation` 5, `depth` 10, `extendLast` 1, `showPrice` 1, `showVolume` 1, `showChange` 1, `changeMode` 0 |

### Other (1)

| Name | Indicator | Draws | Inputs (defaults) |
|---|---|---|---|
| `MOONPHASES` | Moon Phases | over the price | `showNew` 1, `showFull` 1 |

## What a page downloads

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

## Develop

```sh
npm install
npm run dev        # the demo page (demo/index.html + demo/main.js), served from the source
                   # it opens in your system's theme, or ?theme=dark / ?theme=light
                   # ?live: a made-up market on 1-minute bars, ticking every second
npm test
npm run build      # dist/: ES module (with its chunks), UMD and type definitions; it fails if the
                   # drawing tools or indicator scripts end up in what every page downloads.
                   # After it, demo/index.html also opens from any static server (e.g. Live Server)
UPDATE_CATALOGUE=1 npx vitest run src/api/catalogue.test.ts   # after adding a drawing tool or built-in indicator
npm run test:browser   # builds, then runs the browser tests (test/browser) in Chromium: the chart, dispose
                       # leaving nothing behind, loading on first use, the demo, and frame rates
npm run load-times     # what a page downloads and how long it takes to show a chart, plain and with
                       # indicators and drawings, unthrottled and on a slow connection
npm run soak           # memory over 5 minutes of live updates (SOAK_MINUTES to change)
```
