# Configuration

[← All docs](README.md)

Everything a chart can be told, in one place: the options `init` takes, and the call that changes each one later. Each part has its own page with the details.

```ts
import { init } from 'candl-charts-lite'

const chart = init('chart', {
  theme: 'dark',
  legend: { volume: false },
  crosshair: true,
  barDetails: true,
  controls: { priceAxis: { show: 'hover', buttons: ['auto', 'log'] } },
  drawings: { toolbar: true, magnet: 'weak' },
  topBar: true,
  bottomBar: true,
  rightBar: true,
  indicatorMenu: { favorites: ['VOL', 'MA', 'RSI'] },
  styles: { candle: { type: 'candles' } },
})!
```

Every option is optional. What you leave out keeps its default, and a key the chart doesn't know is named in a console warning.

## Options at a glance

| Option | What it sets | Default | Change it later with | Details |
|---|---|---|---|---|
| `theme` | `'light'` or `'dark'` | `'light'` | `setTheme(theme)` | [Styles](styles.md#light-and-dark-defaults) |
| `legend` | The legend at the top left: `true`, `false`, or each part | everything shown | `setLegend(parts)` | [Legend](#legend) |
| `crosshair` | The crosshair: `true`, `false`, or each part | everything shown | `setCrosshair(parts)` | [Crosshair](#crosshair) |
| `barDetails` | The card shown when the mouse is held on a bar | `true` | `setBarDetails(on)` | [Bar details](#bar-details) |
| `controls` | The buttons on the chart, its panes, indicator rows and price axis | all groups, shown on hover | `setControls(groups)` | [Buttons](controls.md) |
| `drawings` | The drawing tools, their sidebar, magnet, keyboard and callbacks | no sidebar, all tools, magnet off | drawing methods | [Drawing tools](drawing-tools.md) |
| `topBar` | The bar along the top: the market, the time frame and chart type menus, the indicator menu's button, a picture, full screen, your own buttons | off | `setTopBar(options)` | [Top bar](top-bar.md#the-top-bar) |
| `bottomBar` | The bar under the chart: range buttons (1D to All), Go to, a UTC clock | off | `setBottomBar(options)` | [Bottom bar](bottom-bar.md) |
| `rightBar` | The bar down the right edge, with Layers: the drawings and indicators on the chart | off | `setRightBar(options)` | [Right bar](top-bar.md#the-right-bar) |
| `indicatorMenu` | Which indicators the indicator popup lists, and which are starred; its script editor and the saved scripts | all built-ins and custom ones, the editor on | (set at `init`); open it with `openIndicatorMenu()` | [Indicator popup](indicator-popup.md), [Script editor](script-editor.md) |
| `selectionBar` | The bar over a selected drawing or indicator: colours, width, style, settings, lock, delete, more | on | (set at `init`) | [Selection bar](selection-bar.md) |
| `logo` | The CandL logo at the bottom left of the price chart, a link to candl.live | on | `setLogo(options)` | [Logo](top-bar.md#the-logo) |
| `contextMenu` | The right-click menus on the chart, its price axis, drawings and indicators: `true`, `false`, or which and items to leave out | on | (set at `init`) | [Right-click menus](context-menus.md) |
| `adapters` | The adapter packages' exports: where the providers, their markets and the bars come from. Without them the chart has no data | none | (set at `init`) | [Adapters](adapters.md) |
| `symbolSearch` | The symbol search on the top bar's market: the adapters' providers' markets. `false`, or `{ filter, onSelect, debounce, typeToOpen }` | on with adapters | (set at `init`) | [Adapters](adapters.md) |
| `apiProviderKey` | A key button in the top bar for the API_PROVIDER_KEY picker: the adapters' providers and their keys, kept in this browser only | on when a provider takes a key | (set at `init`); read it with `getApiProviderKey()` | [API_PROVIDER_KEY picker](api-provider-key.md) |
| `styles` | Colours, chart type, grid, axes, price marks, watermark, time zone (the [chart settings](chart-settings.md) dialog changes them too) | the theme's defaults | `setStyles(styles)` | [Styles](styles.md) |
| `layouts` | The layout button and the desktops menu in the top bar; their use turns the chart into a workspace (`true` or `{ onWorkspace, desktops, sync }`) | off | (set at `init`); or `toWorkspace(chart)` | [From one chart to a layout](workspace.md#from-one-chart-to-a-layout) |
| `loading` | How long the loader has to answer, retrying after a failure, the spinner while the first bars load | 20 s, retry, spinner | (set at `init`) | [When a load fails](getting-started.md#when-a-load-fails) |

Several charts in one container take these options too, each chart getting them, with a few of the workspace's own: see [Several charts and desktops](workspace.md#options).

The symbol and period aren't options: they're set with `setSymbol` and `setPeriod` (see [Getting started](getting-started.md)), or by the symbol search. The bars come from the `adapters`; `setDataLoader` is the low-level hook they use, still there for data you make yourself (see [Adapters](adapters.md#data-loaders)). Indicators are added with `createIndicator` (see [Indicators](indicators.md)).

## Legend

The legend at the top left: the title, the values of the bar under the crosshair (the latest bar otherwise), and a row for each indicator.

| Part | Shows | Default |
|---|---|---|
| `show` | The legend at all | `true` |
| `symbol` | The symbol's `name`, or its `ticker` | `true` |
| `period` | The period, e.g. `1D` | `true` |
| `exchange` | The symbol's `exchange`, or its `market` | `true` |
| `open`, `high`, `low`, `close` | Each price | `true` |
| `change` | The bar's change and its percentage | `true` |
| `volume` | The bar's volume | `true` |
| `indicators` | A row for each indicator: under the values, or at the top of its pane | `true` |
| `indicatorInputs` | The inputs after the name: "RSI 14" rather than "RSI" | `true` |
| `indicatorValues` | Each indicator's values | `true` |

```ts
init('chart', { legend: false })                    // no legend
init('chart', { legend: { volume: false } })        // everything but the volume
chart.setLegend({ indicatorInputs: false })         // later; what you leave out stays as it is
chart.getLegend()                                   // every part, true or false
```

## Crosshair

| Part | Shows | Default |
|---|---|---|
| `show` | The crosshair at all | `true` |
| `horizontalLine` | The line across | `true` |
| `verticalLine` | The line down | `true` |
| `priceLabel` | The price on the price axis | `true` |
| `timeLabel` | The time on the time axis | `true` |

```ts
init('chart', { crosshair: { horizontalLine: false } })
chart.setCrosshair(false)
chart.getCrosshair()
```

The crosshair follows the pointer freely. With the drawing magnet on (`drawings.magnet`, or the sidebar's magnet button) it snaps to the bar's wick and its nearest open, high, low or close, and its price label shows that exact price. Its colour, width and line style are in [Styles](styles.md) (`crosshair.horizontal.line`, `crosshair.vertical.line`).

## Bar details

Holding the mouse on a bar for half a second, without moving, shows its details in a card beside the pointer: open, high, low, close, change, range and volume, or on a volume bar its volume and change from the bar before. Moving away, clicking or scrolling closes it.

```ts
init('chart', { barDetails: false })
chart.setBarDetails(true)
```

## Buttons

Four groups, each with `show` (`'hover'`, `'always'` or `'never'`) and `buttons`; `false` hides a group. Full details, and buttons of your own, are in [Buttons on the chart](controls.md).

| Group | Where | Built-in buttons | Default |
|---|---|---|---|
| `controls.main` | Bottom middle of the chart | `zoomOut`, `zoomIn`, `scrollLeft`, `scrollRight`, `reset` | all, on hover |
| `controls.pane` | Top right of each indicator pane | `moveUp`, `moveDown`, `remove`, `collapse`, `maximize` | all, on hover |
| `controls.indicator` | After each indicator's row in the legend | `visibility`, `remove` | both, on hover |
| `controls.priceAxis` | Foot of the price axis | `auto`, `log`, `percent` | `auto` and `log`, always shown |

## Drawings

Full details are in [Drawing tools](drawing-tools.md).

| Option | What it sets | Default |
|---|---|---|
| `drawings.toolbar` | The drawing sidebar: a 40 px panel 4 px in from the chart's left edge, with the tools by group, measure, the magnet (its corner opens Weak and Strong), lock, hide and remove all, and a light/dark switch. Without it the chart starts at the element's left edge | `false` |
| `drawings.themeButton` | The light/dark switch at the sidebar's foot | `true` |
| `drawings.tools` | Which tools may be used, by name | all 63 |
| `drawings.magnet` | Points (and the crosshair) snap to the nearest open, high, low or close: `'off'`, `'weak'` or `'strong'` | `'off'` |
| `drawings.keyboard` | Escape, Delete, Enter, Ctrl/Cmd+Z and +Shift+Z (or +Y) while the chart has focus | `true` |
| `drawings.onToolChange` | Called with the tool's name when one is armed, and with `null` after a drawing is placed | none |
| `drawings.onChange` | Called when the drawings change: a good moment to save `chart.exportDrawings()` | none |

Giving the `drawings` option fetches the drawing tools when the chart is made. Without it they're fetched the first time a drawing method is called, or when the symbol has saved drawings (see [What a page downloads](loading.md)).

## Top bar, bottom bar, right bar, indicator menu and logo

Full details are in [Top bar, indicator menu, right bar and logo](top-bar.md) and [Bottom bar](bottom-bar.md).

| Option | What it sets | Default |
|---|---|---|
| `topBar` | `true`, `false`, or `{ show, items, periods, customPeriod, onSymbolClick }` | off |
| `topBar.items` | In order: `'symbol'`, `'apiProviderKey'` (with the `apiProviderKey` option; right after `'symbol'` unless placed), `'periods'`, `'chartType'`, `'indicators'`, `'theme'`, `'screenshot'`, `'fullscreen'`, `'spacer'`, and buttons of your own `{ icon, title, onClick }`; in a [workspace](workspace.md), or with `layouts`, `'layout'` and `'desktops'` too (added before the picture and full screen unless placed) | `['symbol', 'apiProviderKey', 'periods', 'chartType', 'indicators', 'spacer', 'screenshot', 'fullscreen']` |
| `topBar.periods` | The periods the time frame menu lists, each `{ span, type, label? }` | 1m, 3m, 5m, 15m, 30m, 1h, 4h, 1D, 1W, 1M |
| `topBar.customPeriod` | The menu's row for a period of your own | `true` |
| `topBar.customPeriodUnits` | The units that row offers (of minute, hour, day, week, month); read at `init` | all five |
| `topBar.onSymbolClick` | Makes the market a button that calls this | none |
| `bottomBar` | `true`, `false`, or `{ show, ranges, goTo, clock }` | off |
| `bottomBar.ranges` | The period each range switches to; `null` leaves it out | 1D 1m, 5D 5m, 1M 30m, 3M 1h, 6M 4h, YTD 1D, 1Y 1D, 5Y 1W, All 1W |
| `bottomBar.goTo` / `clock` | The calendar button; the UTC clock | `true` / `true` |
| `rightBar` | `true`, `false`, or `{ show, items, open }` | off |
| `rightBar.items` / `open` | Its buttons (`'layers'`); the one whose panel is open | `['layers']` / `null` |
| `indicatorMenu.include` / `exclude` | Which built-ins the menu lists | all |
| `indicatorMenu.favorites` | Starred and listed first until the viewer stars their own (kept in localStorage under `candl-charts.indicator-favourites.v1`) | none |
| `indicatorMenu.custom` | List the indicators made with `createCustomIndicator` | `true` |
| `indicatorMenu.editor` | The [script editor](script-editor.md) on the Custom tab, opened by a legend row's `{ }` too | `true` |
| `indicatorMenu.scripts` | The saved scripts to start with, in place of what this browser kept | none |
| `indicatorMenu.storeScripts` | Keep the saved scripts in localStorage under `candl-charts.scripts.v1` (`false`: for the whole page) | `true` |
| `indicatorMenu.onScriptsChange` | Told the list of saved scripts whenever one is saved or removed | none |
| `logo` | `true`, `false`, or `{ show, link }` | on |
| `logo.link` | Where a click on it goes, in a new tab; `null` for none | `'https://candl.live/'` |

Each is fetched only when it is asked for: the top bar with `topBar` or `openIndicatorMenu()`, the menu when it first opens, the bottom and right bars with their options.

## Right-click menus, the selection bar, the dialogs and the API_PROVIDER_KEY picker

Full details are in [Right-click menus](context-menus.md), [Selection bar](selection-bar.md), [Chart settings](chart-settings.md), [Indicator settings](indicator-settings.md), [Drawing settings](drawing-settings.md) and [API_PROVIDER_KEY picker](api-provider-key.md). Each is fetched when first used.

| Option | What it sets | Default |
|---|---|---|
| `contextMenu` | `true`, `false`, or `{ chart, priceAxis, drawing, indicator, exclude }` | `true` |
| `contextMenu.chart` / `priceAxis` / `drawing` / `indicator` | Each menu on or off | `true` |
| `contextMenu.exclude` | Items left out of every menu, by id (`'copyPrice'`, `'objectTree'`, `'delete'`…) | `[]` |
| `selectionBar` | The bar over a selected drawing or indicator: colour, width, style, settings, lock, delete | `true` |
| `apiProviderKey` | `true`, `false`, or `{ show, storage }`: a button in the top bar, right after the market, for the API_PROVIDER_KEY picker (the icon of the chart's provider while it is in use), listing the adapters' providers. Needs `topBar` | on when an adapter's provider has fields or a login |
| `apiProviderKey.storage` | Where a new key is saved: `'local'` (this device) or `'session'` (this tab, until it closes) | `'local'` |

The API_PROVIDER_KEY is a data provider's credentials, which the picker keeps in this browser only, one per provider. The chart itself sends it nowhere: each provider's adapter reads its own key (`ctx.key()`) to talk to the provider. `getApiProviderKey(provider?)` and the `apiProviderKeyChange` and `apiProviderKeyExpired` events hand it to your page.

The chart settings dialog shows what `init` was given (`styles`, `legend`, `crosshair`, else the defaults) and changes it through `setStyles`, `setLegend` and `setCrosshair`, so `getState()` and these options stay the one record of how the chart looks.

## Styles

How the chart looks. Every style, its values and the light and dark defaults are in [Styles](styles.md).

| Group | What it holds |
|---|---|
| `styles.grid` | The grid: on or off, colour and line style of each direction |
| `styles.candle.type` | The chart type: candles, bars, line, area, renko and the rest (19 in all) |
| `styles.candle.bar` | Up and down colours of bodies, borders and wicks; which of them to draw |
| `styles.candle.area` | The line and fill of line, area and step charts |
| `styles.candle.tooltip` | The legend's parts, another way to set [Legend](#legend) |
| `styles.candle.priceMark` | The last price's line, tag and countdown; the high and low marks |
| `styles.indicator` | The value tags of indicators on the price axis |
| `styles.xAxis`, `styles.yAxis` | Axis text colour and size, axis line colour |
| `styles.separator` | The line between panes |
| `styles.crosshair` | The crosshair's lines |
| `styles.background` | The background colour, or a top-to-bottom gradient |
| `styles.watermark` | A watermark behind the bars |
| `styles.margins` | Space above and below the bars, and to the right of the newest one |
| `styles.sessionBreaks` | A line where each session begins: on or off, colour, width and style ([Session breaks](styles.md#session-breaks)) |
| `styles.timezone`, `styles.dateFormat`, `styles.hour12` | How times and dates are written |

## The symbol

`chart.setSymbol(symbol)` isn't an option, but it configures what the chart writes:

| Field | Use | Default |
|---|---|---|
| `ticker` | Required. Names the market; each ticker keeps its own drawings | none |
| `name` | The legend's title, in place of the ticker | the ticker |
| `exchange` (or `market`) | After the period in the legend's title | none |
| `pricePrecision` | Decimals on the price axis, the legend and the last-price tag | `2` |
| `timezone` | The exchange's IANA time zone: session breaks fall on its days | none: the chart's time zone |
| `session` | The regular session there, `'HHMM-HHMM'`: a break where it opens | none: midnight |

Any other field you add is kept and handed back to your data loader.
