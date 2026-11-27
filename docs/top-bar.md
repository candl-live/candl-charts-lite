# Top bar, indicator menu, right bar and logo

[← All docs](README.md)

## The top bar

A bar along the top of the chart, 40 px high and 4 px in from the container's edges: the market (its logo and ticker), the time frame menu, the chart type menu, Indicators, and at the right a picture of the chart and full screen. A light/dark switch and buttons of your own can go in it too. The chart draws below it. It is off by default.

```ts
const chart = init('chart', {
  topBar: true,   // the default items and periods
})!

// or, item by item
init('chart', {
  topBar: {
    items: ['symbol', 'periods', 'chartType', 'indicators', 'spacer', 'theme', 'screenshot', 'fullscreen', {
      title: 'Share',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12.5 4.5V15.5M8 9L12.5 4.5 17 9"/></svg>',
      onClick: ({ chart }) => share(chart.toImage()),
    }],
    periods: [{ span: 1, type: 'day' }, { span: 1, type: 'week' }, { span: 1, type: 'month', label: 'Month' }],
    customPeriod: false,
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
| `items` | The items, in order: `'symbol'`, `'periods'`, `'chartType'`, `'indicators'`, `'theme'`, `'screenshot'`, `'fullscreen'`, `'spacer'` (pushes what follows to the right) and buttons of your own | `['symbol', 'periods', 'chartType', 'indicators', 'spacer', 'screenshot', 'fullscreen']` |
| `periods` | The periods the time frame menu lists, each `{ span, type, label? }` | 1m, 3m, 5m, 15m, 30m, 1h, 4h, 1D, 1W, 1M |
| `customPeriod` | The menu's last row: a number, a unit and Add, for a period of your own | `true` |
| `onSymbolClick` | Makes the market a button that calls this with `{ chart }` (your own symbol search); without it the market is a label | `null` |

- **The market** is the symbol's `logo` (an image address, given to `setSymbol`) and its ticker in bold; its `name` is the tooltip. It follows `setSymbol`. There is no data source or account in the bar.
- **The time frame menu** says the period short (`1m`, `4h`, `1D`) with a mark in its corner. It lists the periods under MINUTES, HOURS and DAYS (seconds and years in sections of their own), each section folding; a pick calls `setPeriod`. With `customPeriod`, a number from 1 to 999 and a unit (min, hour, day, week, month) and Add sets that period and lists it for this chart. Offer only periods your data loader answers.
- **The chart type menu** shows the chart type's icon with a corner mark. It lists the 19 types in two columns, under Bars & candles, Lines & areas and Re-binned; a pick calls `setStyles({ candle: { type } })`.
- **Indicators** opens and closes the [indicator menu](#the-indicator-menu) beside it.
- **The picture** (a camera with a corner mark) opens a menu: Download image (`toImage()` as a PNG named after the ticker and period, e.g. `BTCUSDT-1D.png`), Copy image (to the clipboard, where the page may write one) and Open in new tab.
- **Full screen** puts the chart's container into full screen (the Fullscreen API), and out again; its icon and name say which a press does. Escape, or the browser, ends it too.
- **Theme** is a switch between light and dark (`setTheme`). The [drawing sidebar](drawing-tools.md) has one at its foot, so the default bar leaves it out.
- **Your own buttons** are `{ icon, title, onClick }`, as on the [buttons on the chart](controls.md): `icon` is SVG markup or an element (scripts, event handlers and links are taken out of it), and `onClick` gets `{ chart }`.
- An item it doesn't know, or a period that isn't one, is left out with a console warning.
- **The keyboard:** left and right arrows, Home and End move along the bar; down opens a menu on the item that is on. In a menu, up and down move, Enter or Space picks, Escape closes it and gives focus back. A press outside closes it. On a chart narrower than 600 px a menu is a sheet across the bottom.
- **Its look:** the bars round the chart share one look in each theme: a `#1f1f1f` ground in dark (white in light) on the chart's own, 32 px cells with 4 px corners, 24 px icons drawn in one-pixel lines, a 1 × 16 px line between blocks (the market | the time frame and chart type | Indicators), a mark in the corner of what opens a menu, and the chart's accent for what is in use. The chart's background colour and accent come from its [styles](styles.md).
- With the drawing sidebar, the [bottom bar](bottom-bar.md) or the right bar on too, the top bar runs the whole width and they sit below it.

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

A panel for adding indicators and changing the ones on the chart, with or without the top bar. The top bar's Indicators button opens it, and so does `openIndicatorMenu()`.

```ts
const chart = init('chart', {
  indicatorMenu: {
    favorites: ['VOL', 'MA', 'RSI'],   // first, under their own heading
    exclude: ['ZIGZAG'],               // or include: [...] for only those
    custom: true,                      // list indicators made with createCustomIndicator
  },
})!

myButton.addEventListener('click', () => chart.openIndicatorMenu())
chart.closeIndicatorMenu()
chart.on('indicatorChange', ({ type, id, name }) => save(chart.getState()))
```

| Option | What it sets | Default |
|---|---|---|
| `indicatorMenu.include` | Only these built-ins are listed (names or aliases, any case) | all of them |
| `indicatorMenu.exclude` | These built-ins are not listed | none |
| `indicatorMenu.favorites` | Listed first, in this order, under Favorites; custom indicators too | none |
| `indicatorMenu.custom` | List the indicators made with `createCustomIndicator` on this page | `true` |

What it holds:

- **A search box**, matching each indicator's name, aliases and full name (`rsi`, `bollinger`, `moving average`): exact names first, then names that start with what was typed, then the rest.
- **The indicators**, favourites first, then by category. A click, or Enter, adds one (`createIndicator`) and keeps the menu open for more.
- **On the chart**: each indicator on the chart (`getIndicators()`), with a button to hide or show it, one to remove it, and one that opens its inputs. Typing a number in an input and leaving it changes the indicator (`updateIndicator`); anything that isn't a number is put back.

The keyboard: focus goes to the search box when the menu opens; the up and down arrows move through the list and Enter adds the one picked; Escape closes the menu and puts focus back where it was. The menu is a dialog, its list a listbox the search box controls, each button named for screen readers. A press outside it closes it.

On a chart narrower than 600 px the menu is a sheet across the bottom, the chart's full width.

Its words are the page's language: see [The language](saving-and-language.md#the-language). Indicator names and categories stay as they are.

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
