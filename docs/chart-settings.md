# Chart settings

[← All docs](README.md)

candl.live's chart settings window: its tabs down the left, each tab's settings on the right, a search that finds a setting on any tab, and Cancel and Ok at the foot. It opens from the chart's right-click menu (Settings…), the price axis's (More settings…, on Scales and lines), or a call:

```ts
chart.openChartSettings()
```

Every change shows on the chart at once and goes through the public API: `setStyles`, `setLegend` and `setCrosshair`. So `getStyles()`, `getLegend()`, `getCrosshair()` and `getState()` always say what the window shows, and the window opens showing what they say: what was given to `init()` (`styles`, `legend`, `crosshair`), else the package's defaults, with any change made since. **Cancel**, **×**, **Escape** and a press on the dim backdrop put back what the window opened with; **Ok** keeps it.

## The tabs

| Tab | Section | Rows | What they set |
|---|---|---|---|
| Symbol | the chart type's name | Candles, Heikin Ashi, Volume Candles, Range: Colour bars based on previous close, Body, Borders, Wick (each on/off with its up and down colours). Hollow Candles: Body, Borders, Wick. Bars, HLC Bars, High-Low: previous close, Up colour, Down colour, Thin bars. Line, Step: Line (colour, width). Area, HLC Area: Line, Fill (top and bottom, with opacity). Columns: previous close, Up, Down. The rest: Up and Down colours | `candle.bar`, `candle.area` |
| | Data modification | Timezone (UTC, This computer, then the cities by today's offset) | `timezone` |
| Status line | Instrument | Status line (the legend at all), Title (symbol, interval, exchange), Chart values (O, H, L, C), Bar change values, Volume | `setLegend` |
| | Indicators | Titles, Inputs, Values | `setLegend` (`indicators`, `indicatorInputs`, `indicatorValues`) |
| Scales and lines | Price labels & lines | Countdown to bar close; Symbol (value, line, and the price line's colour, width and style); Indicators (value); High and low (value, line) | `candle.priceMark`, `indicator.lastValueMark` |
| | Time scale | Date format, Time hours format (24 or 12 hours) | `dateFormat`, `hour12` |
| Canvas | Chart basic styles | Background (solid or gradient, and its colours), Vertical and Horizontal grid lines (on/off, colour with opacity, line style), Pane separators, Crosshair (on/off, colour, width, style) and its lines and labels | `background`, `grid`, `separator`, `crosshair` and `setCrosshair` |
| | Watermark | Show watermark; then Symbol, Interval, Size, Position, Watermark colour, Opacity, Custom text | `watermark` |
| | Scales | Text (colour), Text size, Lines (colour) | `xAxis`, `yAxis` |
| | Margins | Top and Bottom (%), Right (bars) | `margins` |
| Events | Events | Session breaks (on/off, and its colour with opacity, width and style) | `sessionBreaks` |

A colour swatch opens candl.live's palette: its 40 colours, a hex field, Default (back to the theme's own colour, a style of `null`), and for a fill its opacity, for a line its width (1 to 4 px) and style (solid, dashed, dotted). A row of switches ("Value, line") is a drop-down that stays open while they are flipped.

Left out, as the package has no public setting for them (or they are candl.live's own): price precision, the legend's logo and title mode and its background, the previous day's close, the plus button, the A and L buttons' and the navigation buttons' visibility (see [the buttons on the chart](controls.md)), alerts and templates.

## Session breaks

The Events tab is candl.live's: one row, **Session breaks**, a switch and a swatch. The swatch's palette has the line's colour with its opacity and its style (solid, dashed, dotted), as on candl.live, and its width (1 to 4 px), which is the package's own (candl.live's are always 1 px). They are `styles.sessionBreaks` (see [Styles](styles.md#session-breaks)): on, dotted, 1 px and the scales' line colour unless `init` or `setStyles` say otherwise. The lines show on charts of bars shorter than a day, where each session begins: on the market's own days when its symbol gives its exchange's time zone (and session hours), else on days in the chart's time zone.

## The keyboard and screen readers

The window is a modal dialog named "Chart settings": focus starts in the search box and stays in the window (Tab goes round), and goes back where it was when the window closes. The tabs are a `tablist`: up and down (or left and right) move along them, Home and End go to the first and last. Escape clears the search first, then closes the window (as Cancel). Every control is named by its row.

On a chart narrower than 560 px the tabs go across the top and the window takes the chart's width.

## Its words

The window's words are the page's language; their names start with `settings` (`settingsTitle`, `settingsTabCanvas`, `settingsShowWatermark`…), listed in `src/api/ui/words.ts`.

## What is fetched

The window is a chunk of its own (about 12 kB gzipped), fetched the first time it opens.
