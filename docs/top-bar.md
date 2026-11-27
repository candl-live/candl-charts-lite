# Top bar, indicator menu and logo

[← All docs](README.md)

## The top bar

A bar along the top of the chart: buttons for the periods your data loader answers, a button that opens the [indicator menu](#the-indicator-menu), a light/dark switch, a button that saves a picture of the chart, and buttons of your own. The chart draws below it, as it draws right of the drawing sidebar. It is off by default.

```ts
const chart = init('chart', {
  topBar: true,   // the default items and periods
})!

// or, item by item
init('chart', {
  topBar: {
    items: ['periods', 'indicators', 'spacer', 'theme', 'screenshot', {
      title: 'Full screen',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 9V5h4M15 5h4v4M19 15v4h-4M9 19H5v-4"/></svg>',
      onClick: ({ chart }) => document.getElementById('chart')!.requestFullscreen(),
    }],
    periods: [{ span: 1, type: 'day' }, { span: 1, type: 'week' }, { span: 1, type: 'month', label: 'Month' }],
  },
})

chart.setTopBar(false)                       // later: hide it (the chart takes the room back)
chart.setTopBar({ periods: [{ span: 1, type: 'hour' }] })   // show it with other periods; the items stay
chart.getTopBar()                            // { show, items, periods }
```

| Part | What it sets | Default |
|---|---|---|
| `show` | The bar at all. `true` shows it with what it holds, `false` hides it; an object shows it unless it says `show: false` | `false` |
| `items` | The items, in order: `'periods'`, `'indicators'`, `'theme'`, `'screenshot'`, `'spacer'` (pushes what follows to the right) and buttons of your own | `['periods', 'indicators', 'spacer', 'theme', 'screenshot']` |
| `periods` | The periods the `'periods'` item offers, each `{ span, type, label? }` | 1m, 5m, 15m, 1h, 4h, 1D, 1W |

- **Periods:** a press calls `setPeriod`, and the button of the period the chart shows is lit, also after a `setPeriod` of your own. Offer only periods your data loader answers. A button says `label`, or the period written short: `1m`, `4h`, `1D`, `1W`, `1M`.
- **Indicators** opens and closes the indicator menu beside it.
- **Theme** is a switch between light and dark (`setTheme`).
- **Screenshot** downloads `toImage()` as a PNG named after the ticker and period, e.g. `BTCUSDT-1D.png`.
- **Your own buttons** are `{ icon, title, onClick }`, as on the [buttons on the chart](controls.md): `icon` is SVG markup or an element (scripts, event handlers and links are taken out of it), and `onClick` gets `{ chart }`.
- An item it doesn't know, or a period that isn't one, is left out with a console warning.
- It takes the chart's colours (its theme, and `styles.background.color`, the axis text colour and the separator colour from [Styles](styles.md)). Left and right arrow keys, Home and End move along it.
- With the drawing sidebar on too, the bar runs the whole width and the sidebar starts below it.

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

The CandL logo, the candle mark and the word CandL, sits at the bottom left of the price chart, just above the time axis (or above the indicator panes below it), and right of the drawing sidebar. It is small and faint (60% opacity) until the pointer is on it, takes no presses but its own, and follows the theme. It is a link to [candl.live](https://candl.live) that opens in a new tab. It is on pictures from `toImage()` too.

```ts
init('chart', { logo: false })            // no logo
init('chart', { logo: { link: null } })   // the logo, not a link
chart.setLogo({ link: 'https://example.com/charts' })          // another address (http or https)
chart.getLogo()                                                // { show, link }
```

| Option | What it sets | Default |
|---|---|---|
| `logo` | `true`, `false`, or `{ show, link }`; an object shows it unless it says `show: false` | `true` |
| `logo.link` | Where a click goes, in a new tab (`rel="noopener"`); `null` for none. An address that isn't `http` or `https` is left out, with a console warning | `'https://candl.live'` |

## What is fetched

The top bar and the indicator menu are one chunk (about 8 kB gzipped), fetched only when the chart has `topBar` or `openIndicatorMenu()` is called. The logo is a chunk of its own (about 2 kB), fetched while the logo shows. `chart.ready()` waits for both. See [What a page downloads](loading.md).
