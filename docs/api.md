# API reference

[← All docs](README.md)

Everything the package exports and every method on a chart. Types for all of it ship with the package.

## From the package

```ts
import { init, initWorkspace, dispose, getSupportedIndicators, getSupportedDrawingTools, getDefaultStyles, setLocale, getLocale, LoadTimeoutError, version } from 'candl-charts-lite'
```

| Function | Returns | Notes |
|---|---|---|
| `init(container, options?)` | the chart, or `null` | `container` is an element (from this page or a frame of it) or its id. `null` when there's no such element. A second `init` on the same element returns the chart already there, as it is: options handed to it are not applied, and a console warning says so. Options: [Configuration](configuration.md) |
| `initWorkspace(container, options?)` | a promise of the workspace, or of `null` | Several charts in a layout, with desktops: its code is fetched first (a chunk of its own). Options: every chart option and the workspace's own. See [Several charts and desktops](workspace.md#the-workspaces-methods) for its methods and events |
| `dispose(chart \| element \| id)` | nothing | Removes the chart, stops its live updates, and leaves the element as it was. Given a chart that was already removed, it does nothing, even when its element holds another chart by now |
| `getSupportedIndicators()` | `IndicatorInfo[]` | Every [built-in indicator](built-in-indicators.md): `name`, `aliases`, `title`, `pane`, `category`, `params` |
| `getSupportedDrawingTools()` | `DrawingToolInfo[]` | Every [drawing tool](drawing-tools.md): `name`, `title`, `group`, `placement` |
| `getDefaultStyles(theme?)` | `ChartStyles` | Every style a new chart starts with in `'light'` (default) or `'dark'`, colours written out |
| `setLocale({ locale?, words? })` | nothing | The language every chart on the page writes in: numbers, month and day names, the chart's own words. See [The language](saving-and-language.md#the-language) |
| `getLocale()` | `{ locale, words }` | The language set now |
| `LoadTimeoutError` | (a class) | What the `error` event gets when the data loader didn't answer in time: `phase` and `timeoutMs` |
| `version` | string | The package's version, as its `package.json` has it |

Calling a method that changes a chart after it was disposed throws `This chart was disposed; call init() for a new one.`

## Data

| Method | Returns | Notes |
|---|---|---|
| `setSymbol({ ticker, name?, exchange?, pricePrecision? })` | nothing | The market to show. Changing it loads its bars again. Any other field is kept and handed back to the loader |
| `getSymbol()` | the symbol, or `null` | |
| `setPeriod({ span, type })` | nothing | `type`: `second`, `minute`, `hour`, `day`, `week`, `month` or `year` |
| `getPeriod()` | the period, or `null` | |
| `setDataLoader({ getBars, subscribeBar?, unsubscribeBar? })` | nothing | The low-level hook for the bars. Market data comes from the `adapters` option, which sets the chart's loader itself; a loader set later replaces it on this chart. See [Adapters](adapters.md#data-loaders) and [Getting started](getting-started.md#the-data-loader) |
| `getDataList()` | `BarData[]` | The bars the chart holds, oldest first |
| `getState()` | `ChartState` | Everything a page would want back next time, as plain JSON. See [Saving and restoring a chart](saving-and-language.md) |
| `setState(state, parts?)` | nothing | Puts back what `getState` gave; `parts` leaves some out |
| `reload()` | nothing | Drops the bars and asks the loader for them again: after a failed first load, or when the data changed underneath |

A bar is `{ timestamp, open, high, low, close, volume? }`: `timestamp` in milliseconds, the rest numbers. A bar without valid numbers is dropped.

## Events

`chart.on(event, handler)` listens and returns a function that stops listening. A handler that throws is logged and stops nothing else.

```ts
const off = chart.on('error', ({ phase, error }) => console.error(phase, error))
// later
off()
```

| Event | The handler gets | When |
|---|---|---|
| `error` | `{ phase, error, chunk? }` | A load failed (`phase` is `'init'`, `'backward'` or `'forward'`), the loader's `subscribeBar` threw (`'subscribe'`), or a part of the library could not be fetched (`'chunk'`, with `chunk` `'drawings'`, `'indicators'`, `'topBar'`, `'indicatorMenu'`, `'bottomBar'`, `'rightBar'`, `'logo'`, `'menus'`, `'selectionBar'`, `'dialogs'`, `'providerPicker'`, `'adapters'`, `'symbolSearch'`, `'rowButtons'`, `'scripts'` or `'scriptEditor'`). `error` is what was thrown, or a `LoadTimeoutError` when the loader didn't answer in time. See [When a load fails](getting-started.md#when-a-load-fails) |
| `loading` | `{ type, loading }` | The chart asked the loader for bars (`loading: true`), or stopped waiting: it answered, failed or ran out of time (`false`). `type` is `'init'`, `'backward'` or `'forward'` |
| `dataLoaded` | `{ type, count, total }` | Bars arrived and are on the chart: `type` is `'init'`, `'backward'` or `'forward'`, `count` how many the loader handed over, `total` how many the chart holds now |
| `visibleRangeChange` | `{ from, to }` | The time window moved: a scroll, a zoom, new bars, or `setVisibleRange`. Milliseconds |
| `crosshairMove` | `{ x, y, time, price, bar }`, or `null` | The pointer moved over the chart; `null` when it left. `x` and `y` are CSS pixels from the chart's top left; `time` is the time under the pointer; `price` is `null` outside the price chart; `bar` is the bar there, or `null` |
| `click` | `{ x, y, time, price, bar }` | A click or tap on the chart (not on one of its buttons) |
| `indicatorChange` | `{ type, id, name }` | An indicator was added (`'add'`), removed (`'remove'`), changed (`'update'`: inputs, colours or pane) or shown or hidden (`'visibility'`): by a call, a button on the chart or the indicator menu |
| `apiProviderKeyChange` | `{ provider, fields, session?, user?, expiresAt? }`, or `null` | The [API_PROVIDER_KEY picker](api-provider-key.md) saved a key, removed it, logged in or out, a session ended, or another tab changed it |
| `apiProviderKeyExpired` | `{ provider, reason }` | A provider's session ended: `'time'` (its expiresAt passed) or `'refused'` (its adapter said the provider refused it). See [API_PROVIDER_KEY picker](api-provider-key.md#when-a-session-ends) |
| `symbolChange` | `{ symbol, instrument }` | The symbol search switched the chart to a market: the symbol set (with `provider` and `nativeId`) and the provider's instrument. See [Adapters](adapters.md) |

The chart listens for the pointer only while `crosshairMove` or `click` has a handler.

## View

| Method | Returns | Notes |
|---|---|---|
| `getVisibleRange()` | `{ from, to }`, or `null` | The time window the chart shows, in milliseconds. It can reach past the loaded bars. `null` before any bars loaded |
| `setVisibleRange({ from, to })` | nothing | Shows that window. Does nothing before the bars loaded. Throws a `TypeError` unless both are numbers with `to` after `from` |
| `scrollToTime(timestamp)` | nothing | Scrolls so the chart's right edge is at that time, keeping the zoom |
| `toImage({ type?, quality? })` | a data URL | The chart as a picture, as it is now (drawn afresh for the picture, on screen or off): bars, indicators, drawings, legend and axes, with the logo, without the buttons, the bars round it or the drawing sidebar. `type` is `'image/png'` (default), `'image/jpeg'` or `'image/webp'` |

## Look

| Method | Returns | Notes |
|---|---|---|
| `setTheme('light' \| 'dark')` / `getTheme()` | nothing / the theme | |
| `setStyles(styles)` / `getStyles()` | nothing / every style | Any part of the styles; what you leave out stays. See [Styles](styles.md) |
| `setLegend(parts \| boolean)` / `getLegend()` | nothing / every part | See [Configuration](configuration.md#legend) |
| `setCrosshair(parts \| boolean)` / `getCrosshair()` | nothing / every part | See [Configuration](configuration.md#crosshair) |
| `setBarDetails(on)` | nothing | The card shown when the mouse is held on a bar |
| `setControls(groups)` | nothing | The buttons on the chart; a group left out stays as it was. See [Buttons](controls.md) |
| `setTopBar(options \| boolean)` / `getTopBar()` | nothing / `{ show, items, periods, customPeriod, onSymbolClick }` | The bar along the top. See [Top bar](top-bar.md#the-top-bar) |
| `setBottomBar(options \| boolean)` / `getBottomBar()` | nothing / `{ show, ranges, goTo, clock }` | The bar under the chart: ranges, Go to, the UTC clock. See [Bottom bar](bottom-bar.md) |
| `setRightBar(options \| boolean)` / `getRightBar()` | nothing / `{ show, items, open }` | The bar down the right edge, with Layers. See [Right bar](top-bar.md#the-right-bar) |
| `setLogo(options \| boolean)` / `getLogo()` | nothing / `{ show, link }` | The CandL logo at the bottom left. See [Logo](top-bar.md#the-logo) |
| `openChartSettings()` | nothing | The chart settings dialog: candles, the status line, scales, the canvas and the watermark, applied with `setStyles`, `setLegend` and `setCrosshair`. See [Chart settings](chart-settings.md) |
| `getApiProviderKey(provider?)` | `{ provider, fields, session?, user?, expiresAt? }`, or `null` | A provider's API_PROVIDER_KEY as the picker saved it (the one saved last without an id), under `candl-charts-data.provider.v1` (this tab's sessionStorage first, then localStorage). The chart sends it nowhere. See [API_PROVIDER_KEY picker](api-provider-key.md) |
| `resize()` | nothing | Only needed after the element was hidden and shown again; the chart follows its element's size by itself |

## Indicators

| Method | Returns | Notes |
|---|---|---|
| `createIndicator(name, { params?, pane? })` | its id, or `null` | A built-in by name (any case) or a custom one. `null`, with a console warning, when no indicator has that name. An on/off input takes `true` or `false` |
| `createCustomIndicator(name, calc, options?)` | its id | Defines an indicator from a function and adds it. See [Indicators](indicators.md#custom-indicators) |
| `createScriptIndicator(source, { name?, params?, pane? })` | a promise of its id | An indicator in the script language, run by the script engine as the built-ins are: checked, saved to the scripts' list and added. Rejects with a `ScriptCompileError` (`message`, `line`, `column`) when it doesn't compile. See [The script editor](script-editor.md#from-code) |
| `getCustomScripts()` | `CustomScript[]` | The saved scripts (`{ id, name, source, pane, updatedAt }`), the last saved first |
| `saveCustomScript({ id?, name?, source, pane? })` | the `CustomScript` saved | Adds one (no `id`) or replaces it; its indicators run the new code. Kept in `localStorage` under `candl-charts.scripts.v1` unless `indicatorMenu.storeScripts` is `false` |
| `removeCustomScript(id)` | whether it was there | Its indicators leave every chart |
| `updateIndicator(id, { params?, colors?, pane? })` | whether it was there | Changes an indicator on the chart: its inputs, its line colours (an array in line order, or `{ lineName: colour }`), or where it draws. What is left out stays |
| `setIndicatorVisible(id, visible)` | whether it was there | A hidden indicator keeps its legend row, dimmed |
| `removeIndicator(id)` | whether it was there | |
| `getIndicators()` | `[{ id, name, params, pane, visible }]` | In the order they were added |
| `openIndicatorMenu()` / `closeIndicatorMenu()` | nothing | The indicator popup (candl.live's indicator window: search, favourites, adding by keyboard, how many are on the chart and Clear all, and the [script editor](script-editor.md) on its Custom tab), with or without the top bar. See [Indicator popup](indicator-popup.md) |
| `openIndicatorSettings(id)` | nothing | An indicator's settings: Inputs, Style (line colours), Visibility; changes go through `updateIndicator` and `setIndicatorVisible`, Cancel puts them back. See [Indicator settings](indicator-settings.md) |

## Drawings

| Method | Returns | Notes |
|---|---|---|
| `setDrawingTool(name \| null)` | whether the tool is available | Arms a tool: the next clicks place it. `null` puts the pointer back |
| `getDrawingTool()` | the armed tool's name, or `null` | |
| `getDrawings()` | `[{ id, type, name, visible, locked }]` | Back to front. Empty until the drawing tools have loaded |
| `setDrawingVisible(id, visible)` | nothing | |
| `setDrawingLocked(id, locked)` | nothing | |
| `removeDrawing(id)` | whether it was there | Before the drawing tools have loaded, it says `true` and removes it once they have |
| `clearDrawings()` | nothing | Every drawing on this symbol, as one undo step |
| `undoDrawing()` / `redoDrawing()` | nothing | |
| `exportDrawings()` | a JSON string | This symbol's drawings, to keep wherever you like |
| `importDrawings(json)` | how many it took | Replaces this symbol's drawings. Throws a `TypeError` when the JSON isn't what `exportDrawings` gave |
| `getDrawingStyle(id)` | `{ [setting]: value }`, or `null` | A drawing's settings by name, as its settings window shows them (its tool's rows: line, fill, text…, plus `points` and `visibility`). `null` before the drawing tools load, or for no such drawing. See [Drawing settings](drawing-settings.md) |
| `setDrawingStyle(id, style)` | whether it was taken | Changes the named settings (values as `getDrawingStyle` gives them; a point may give only `{ time }` or `{ price }`) as one undo step. `false`, with a warning and nothing changed, for a setting or value the tool doesn't take |

## Loading

| Method | Returns | Notes |
|---|---|---|
| `ready()` | a promise of `true` or `false` | Resolves once what this chart uses has loaded: the drawing tools, the built-in indicators' code, the top, bottom and right bars and the logo. `false` when a part could not be fetched (the `error` event says which; the next call that needs it tries again). See [What a page downloads](loading.md) |
| `isDisposed()` | boolean | |

## Types

The types resolve under TypeScript's `bundler`, `node16` and `nodenext` module resolution, for `import` and for `require`.

`Workspace`, `WorkspaceOptions`, `WorkspaceDesktopsOptions`, `WorkspaceState`, `DesktopState`, `DesktopInfo`, `LayoutId`, `LayoutSync`, `WorkspaceEventMap`, `WorkspaceEventName`, `ChartOptions`, `ChartTheme`, `BarData`, `Period`, `PeriodType`, `SymbolInfo`, `DataLoader` and its parameter types, `ChartStyles`, `ChartStylesInput`, `ChartType`, `LineStyle`, `LegendOptions`, `LegendParts`, `CrosshairOptions`, `CrosshairParts`, `ControlsOptions`, `ControlGroup`, `ControlsShow`, `CustomButton`, `MainButton`, `PaneButton`, `IndicatorButton`, `PriceAxisButton`, `ChartIndicator`, `CreateIndicatorOptions`, `UpdateIndicatorOptions`, `IndicatorParams`, `IndicatorColors`, `ChartEventMap`, `ChartEventName`, `ChartEventHandler`, `ChartErrorEvent`, `ChartPointerEvent`, `DataLoadedEvent`, `IndicatorChangeEvent`, `VisibleRange`, `TopBarOptions`, `TopBarSettings`, `TopBarItem`, `TopBarPeriod`, `BottomBarOptions`, `BottomBarSettings`, `BottomBarRange`, `RightBarOptions`, `RightBarSettings`, `RightBarItem`, `IndicatorMenuOptions`, `LogoOptions`, `LogoSettings`, `CustomIndicatorCalc`, `CustomIndicatorOptions`, `CustomScript`, `ScriptIndicatorOptions`, `ScriptCompileError` (a type: the class is what `createScriptIndicator` rejects with), `IndicatorInfo`, `IndicatorPane`, `ChartDrawing`, `DrawingOptions`, `DrawingToolInfo`, and the [adapter interface](adapters.md#the-interface): `ChartAdapter`, `ProviderAdapter`, `ProviderField`, `ProviderContext`, `ProviderKey`, `ProviderLoginResult`, `Instrument`, `SymbolSearchOptions`, `SymbolChangeEvent`, `ApiProviderKey`, `ApiProviderKeyOptions`, `ApiProviderKeyExpiredEvent`.
