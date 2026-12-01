# Top bar, indicator menu, right bar and logo

[← All docs](README.md)

## The top bar

A bar along the top of the chart, 40 px high and 4 px in from the container's edges: the market (its logo and ticker), the [data provider key](api-provider-key.md) button (with [adapters](adapters.md) whose providers take a key), the time frame menu, the chart type menu, Indicators, and at the right a picture of the chart and full screen. A light/dark switch and buttons of your own can go in it too. The chart draws below it. It is off by default.

```ts
const chart = init('chart', {
  topBar: true,   // the default items and periods
})!

// or, item by item
init('chart', {
  topBar: {
    items: ['symbol', 'apiProviderKey', 'periods', 'chartType', 'indicators', 'spacer', 'theme', 'screenshot', 'fullscreen', {
      title: 'Share',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12.5 4.5V15.5M8 9L12.5 4.5 17 9"/></svg>',
      onClick: ({ chart }) => share(chart.toImage()),
    }],
    periods: [{ span: 1, type: 'day' }, { span: 1, type: 'week' }, { span: 1, type: 'month', label: 'Month' }],
    customPeriodUnits: ['day', 'week', 'month'],   // a loader of daily bars: no minutes or hours in the custom row
    onSymbolClick: ({ chart }) => openMySymbolSearch(chart),
  },
})

chart.setTopBar(false)                       // later: hide it (the chart takes the room back)
chart.setTopBar({ periods: [{ span: 1, type: 'hour' }] })   // show it with other periods; the items stay
chart.getTopBar()                            // { show, items, periods, customPeriod, onSymbolClick }
```

| Part | What it sets | Default |
|---|---|---|
| `show` | The bar at all. `true` shows it with what it holds, `false` hides it; an object shows it unless it says `show: false` | `false` |
| `items` | The items, in order: `'symbol'`, `'apiProviderKey'` (the [data provider key](api-provider-key.md) button, shown only when the `apiProviderKey` option is on), `'periods'`, `'chartType'`, `'indicators'`, `'theme'`, `'screenshot'`, `'fullscreen'`, `'spacer'` (pushes what follows to the right) and buttons of your own; in a [workspace](workspace.md), `'layout'` (the layout menu) and `'desktops'` (the desktops menu), which a chart of its own leaves out. Items of your own that leave out `'apiProviderKey'` get it right after `'symbol'` | `['symbol', 'apiProviderKey', 'periods', 'chartType', 'indicators', 'spacer', 'screenshot', 'fullscreen']` |
| `periods` | The periods the time frame menu lists, each `{ span, type, label? }` | 1m, 3m, 5m, 15m, 30m, 1h, 4h, 1D, 1W, 1M |
| `customPeriod` | The menu's last row: a number, a unit and Add, for a period of your own | `true` |
| `customPeriodUnits` | The units that row offers, of `'minute'`, `'hour'`, `'day'`, `'week'` and `'month'`: those your data loader answers. Read from the options given to `init`; `setTopBar` doesn't change it and `getTopBar` doesn't return it | all five |
| `onSymbolClick` | Makes the market a button that calls this with `{ chart }` (your own symbol search); without it the market is a label | `null` |

- **The market** is the symbol's `logo` (an image address, given to `setSymbol`) and its ticker in bold; its `name` is the tooltip. It follows `setSymbol`. There is no data source or account in the bar.
- **The data provider key** is right after the market. It shows the icon of the provider the chart's market comes from while that provider is in use (one that takes no key, one logged in, or one whose key is saved), and a key otherwise; its name says *<provider> · logged in as …*, the provider's name, or *Connect a data provider*. A press opens the [picker](api-provider-key.md).
- **The time frame menu** says the period short (`1m`, `4h`, `1D`) with a mark in its corner. It lists the periods under MINUTES, HOURS and DAYS (seconds and years in sections of their own), each section folding; a pick calls `setPeriod`. With `customPeriod`, a number from 1 to 999 and a unit (min, hour, day, week, month, or those `customPeriodUnits` names) and Add (or Enter) sets that period and lists it for this chart; a number that isn't one is marked, and a period as long as one listed (60 minutes, 7 days) picks that one. Offer only periods your data loader answers.
- **The chart type menu** shows the chart type's icon with a corner mark. It lists the 19 types in two columns, under Bars & candles, Lines & areas and Re-binned; a pick calls `setStyles({ candle: { type } })`.
- **Indicators** opens and closes the [indicator menu](#the-indicator-menu) beside it.
- **The picture** (a camera with a corner mark) opens a menu: Download image (`toImage()` as a PNG named after the ticker and period, e.g. `BTCUSDT-1D.png`), Copy image (to the clipboard, where the page may write one) and Open in new tab.
- **Full screen** puts the chart's container into full screen (the Fullscreen API), and out again; its icon and name say which a press does. Escape, or the browser, ends it too.
- **Theme** is a switch between light and dark (`setTheme`). The [drawing sidebar](drawing-tools.md) has one at its foot, so the default bar leaves it out.
- **Your own buttons** are `{ icon, title, onClick }`, as on the [buttons on the chart](controls.md): `icon` is SVG markup or an element (scripts, event handlers and links are taken out of it), and `onClick` gets `{ chart }`.
- An item it doesn't know, or a period that isn't one, is left out with a console warning.
- **The keyboard:** left and right arrows, Home and End move along the bar; down opens a menu on the item that is on. In a menu, up and down move, Enter or Space picks, Escape closes it and gives focus back. A press outside closes it. On a chart narrower than 600 px a menu is a sheet across the bottom.
- **Its look:** the bars round the chart share one look in each theme: a `#1f1f1f` ground in dark (white in light) on the chart's own, 32 px cells with 4 px corners, 24 px icons drawn in one-pixel lines, a 1 × 16 px line between blocks (the market | the data provider key | the time frame and chart type | Indicators), a mark in the corner of what opens a menu, and the chart's accent for what is in use. The chart's background colour and accent come from its [styles](styles.md).
- With the drawing sidebar, the [bottom bar](bottom-bar.md) or the right bar on too, the top bar runs the whole width and they sit below it.
- In a [workspace](workspace.md) there is one top bar, round all the charts, acting on the active one; its layout button shows the layout in use and its desktops button the desktop's name. Full screen shows the whole workspace.

## The right bar

A thin bar down the chart's right edge with **Layers**: a press opens a panel beside it listing what is on the chart, the drawings and then the indicators, newest first. Each row shows its name and, under the pointer, buttons to show or hide it, to lock it (a drawing) and to remove it; a press on a drawing's row selects it on the chart. Up and down move along the rows and Delete removes one. The list follows the chart as drawings and indicators come and go. The chart makes room for the bar (48 px) and the open panel (222 px more). It is off by default.

```ts
init('chart', { rightBar: true })                   // the bar, Layers closed
init('chart', { rightBar: { open: 'layers' } })     // Layers open at once
chart.setRightBar(false)
chart.getRightBar()                                                      // { show, items, open }
```

| Option | What it sets | Default |
|---|---|---|
| `rightBar` | `true`, `false`, or `{ show, items, open }`; an object shows it unless it says `show: false` | `false` |
| `rightBar.items` | Its buttons, top down: `'layers'` | `['layers']` |
| `rightBar.open` | The item whose panel is open, or `null` (a press on the bar's button changes it) | `null` |

## The indicator menu

The indicator popup: candl.live's indicator window, for adding indicators, with or without the top bar. The top bar's Indicators button opens and closes it, and so does `openIndicatorMenu()`. Its options are `indicatorMenu` (include, exclude, favorites, custom). See [The indicator popup](indicator-popup.md); each indicator's own settings are in [Indicator settings](indicator-settings.md).

```ts
const chart = init('chart', {
  indicatorMenu: { favorites: ['VOL', 'MA', 'RSI'], exclude: ['ZIGZAG'] },
})!

myButton.addEventListener('click', () => chart.openIndicatorMenu())
chart.closeIndicatorMenu()
```

### The indicatorChange event

Every change to the chart's indicators, from the menu, a call, or a button on the chart, emits `indicatorChange` with `{ type, id, name }`: `type` is `'add'`, `'remove'`, `'update'` (its inputs, colours or pane) or `'visibility'`.

## The logo

The CandL logo, the candle mark (28 px high) and the word CandL (18 px), sits at the bottom left of the price chart, 10 px above the time axis (or above the indicator panes below it), and right of the drawing sidebar. It takes no presses but its own and follows the theme. It is a link to [candl.live](https://candl.live/) that opens in a new tab. It is on pictures from `toImage()` too.

```ts
init('chart', { logo: false })            // no logo
init('chart', { logo: { link: null } })   // the logo, not a link
chart.setLogo({ link: 'https://example.com/charts' })          // another address (http or https)
chart.getLogo()                                                // { show, link }
```

| Option | What it sets | Default |
|---|---|---|
| `logo` | `true`, `false`, or `{ show, link }`; an object shows it unless it says `show: false` | `true` |
| `logo.link` | Where a click goes, in a new tab (`rel="noopener"`); `null` for none. An address that isn't `http` or `https` is left out, with a console warning | `'https://candl.live/'` |

## What is fetched

Each part is a chunk of its own, fetched only when the chart uses it: the top bar (about 10 kB gzipped) with `topBar` or `openIndicatorMenu()`, the indicator menu (about 6 kB) when it first opens, the [bottom bar](bottom-bar.md) (about 5 kB) with `bottomBar`, the right bar (about 4 kB) with `rightBar`, and the logo (about 2 kB) while it shows. They share their words and colours in two small chunks (about 1 kB each). `chart.ready()` waits for them. See [What a page downloads](loading.md).
