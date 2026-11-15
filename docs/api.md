# API reference

[← All docs](README.md)

Everything the package exports and every method on a chart. Types for all of it ship with the package.

## From the package

```ts
import { init, dispose, getSupportedIndicators, getSupportedDrawingTools, getDefaultStyles, version } from 'candl-charts'
```

| Function | Returns | Notes |
|---|---|---|
| `init(container, options?)` | the chart, or `null` | `container` is an element or its id. `null` when there's no such element. A second `init` on the same element returns the chart already there. Options: [Configuration](configuration.md) |
| `dispose(chart \| element \| id)` | nothing | Removes the chart, stops its live updates, and leaves nothing behind on the page |
| `getSupportedIndicators()` | `IndicatorInfo[]` | Every [built-in indicator](built-in-indicators.md): `name`, `aliases`, `title`, `pane`, `category`, `params` |
| `getSupportedDrawingTools()` | `DrawingToolInfo[]` | Every [drawing tool](drawing-tools.md): `name`, `title`, `group`, `placement` |
| `getDefaultStyles(theme?)` | `ChartStyles` | Every style a new chart starts with in `'light'` (default) or `'dark'`, colours written out |
| `version` | string | The package's version |

Calling a method that changes a chart after it was disposed throws `This chart was disposed; call init() for a new one.`

## Data

| Method | Returns | Notes |
|---|---|---|
| `setSymbol({ ticker, name?, exchange?, pricePrecision?, volumePrecision? })` | nothing | The market to show. Changing it loads its bars again |
| `getSymbol()` | the symbol, or `null` | |
| `setPeriod({ span, type })` | nothing | `type`: `second`, `minute`, `hour`, `day`, `week`, `month` or `year` |
| `getPeriod()` | the period, or `null` | |
| `setDataLoader({ getBars, subscribeBar?, unsubscribeBar? })` | nothing | Where the bars come from: see [Getting started](getting-started.md#the-data-loader) |
| `getDataList()` | `BarData[]` | The bars the chart holds, oldest first |

A bar is `{ timestamp, open, high, low, close, volume? }`: `timestamp` in milliseconds, the rest numbers. A bar without valid numbers is dropped.

## Look

| Method | Returns | Notes |
|---|---|---|
| `setTheme('light' \| 'dark')` / `getTheme()` | nothing / the theme | |
| `setStyles(styles)` / `getStyles()` | nothing / every style | Any part of the styles; what you leave out stays. See [Styles](styles.md) |
| `setLegend(parts \| boolean)` / `getLegend()` | nothing / every part | See [Configuration](configuration.md#legend) |
| `setCrosshair(parts \| boolean)` / `getCrosshair()` | nothing / every part | See [Configuration](configuration.md#crosshair) |
| `setBarDetails(on)` | nothing | The card shown when the mouse is held on a bar |
| `setControls(groups)` | nothing | The buttons on the chart; a group left out stays as it was. See [Buttons](controls.md) |
| `resize()` | nothing | Only needed after the element was hidden and shown again; the chart follows its element's size by itself |

## Indicators

| Method | Returns | Notes |
|---|---|---|
| `createIndicator(name, { params?, pane? })` | its id, or `null` | A built-in by name (any case) or a custom one. `null`, with a console warning, when no indicator has that name |
| `createCustomIndicator(name, calc, options?)` | its id | Defines an indicator from a function and adds it. See [Indicators](indicators.md#custom-indicators) |
| `setIndicatorVisible(id, visible)` | whether it was there | A hidden indicator keeps its legend row, dimmed |
| `removeIndicator(id)` | whether it was there | |
| `getIndicators()` | `[{ id, name, params, pane, visible }]` | In the order they were added |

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

## Loading

| Method | Returns | Notes |
|---|---|---|
| `ready()` | a promise | Resolves once what this chart uses has loaded: the drawing tools and the built-in indicators' code. See [What a page downloads](loading.md) |
| `isDisposed()` | boolean | |

## Types

`ChartOptions`, `ChartTheme`, `BarData`, `Period`, `PeriodType`, `SymbolInfo`, `DataLoader` and its parameter types, `ChartStyles`, `ChartStylesInput`, `ChartType`, `LineStyle`, `LegendOptions`, `LegendParts`, `CrosshairOptions`, `CrosshairParts`, `ControlsOptions`, `ControlGroup`, `ControlsShow`, `CustomButton`, `MainButton`, `PaneButton`, `IndicatorButton`, `PriceAxisButton`, `ChartIndicator`, `CreateIndicatorOptions`, `CustomIndicatorCalc`, `CustomIndicatorOptions`, `IndicatorInfo`, `IndicatorPane`, `ChartDrawing`, `DrawingOptions`, `DrawingToolInfo`.
