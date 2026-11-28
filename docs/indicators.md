# Indicators

[← All docs](README.md)

```ts
const vol = chart.createIndicator('VOL')                       // in its own pane
const ma = chart.createIndicator('MA', { params: { period: 20 } }) // over the price
chart.createIndicator('RSI', { pane: 'main' })                   // move a pane indicator over the price

chart.getIndicators()   // [{ id, name, params, pane, visible }, ...]
chart.updateIndicator(ma, { params: { period: 50 }, colors: ['#ff6d00'] })  // change it where it is
chart.setIndicatorVisible(ma, false)  // hide it (its legend row stays, dimmed); true shows it again
chart.removeIndicator(vol)
```

- `chart.createIndicator(name, { params?, pane? })` adds a built-in by name (any case, see the [built-in indicators](built-in-indicators.md)) or a custom indicator by the name you gave it. It returns the indicator's id, or `null` (with a console warning) when no indicator has that name. `params` changes any of its inputs (numbers; `true` or `false` for an on/off input); an input it doesn't have is reported in the console. `pane` is `'main'` (over the price) or `'separate'` (its own pane below); by default each indicator goes where it belongs.
- `chart.updateIndicator(id, { params?, colors?, pane? })` changes an indicator already on the chart and returns whether it was there. `params` takes any of its inputs (the rest stay); `colors` is an array in the order of its lines, or `{ lineName: colour }`; `pane` moves it over the price or into a pane of its own.
- `chart.setIndicatorVisible(id, visible)` hides or shows it; a hidden indicator keeps its row in the legend, dimmed.
- `chart.removeIndicator(id)` takes it off and returns whether it was there.
- Each indicator has a row in the legend; see [Its row in the legend](#its-row-in-the-legend).
- `chart.getIndicators()` lists the chart's indicators in the order they were added.
- `getSupportedIndicators()` (imported from the package) returns the [built-in indicators](built-in-indicators.md) as data.

Built-in indicators run in background workers, so a chart with many of them stays smooth; their code is fetched the first time a chart adds one (see [What a page downloads](loading.md)). They recalculate at once when bars load, and at most once a second on live updates. A `source` input picks the price an indicator reads: `0` close, `1` open, `2` high, `3` low, `4` (high + low) / 2, `5` (high + low + close) / 3, `6` (open + high + low + close) / 4.

### Its row in the legend

Each indicator's row is candl.live's: a short dash in the indicator's colour, its name and inputs (*SMA 9*) in the muted ink, and its value at the bar under the crosshair in the bright ink. An indicator with several lines has one dash, in its first line's colour, and its values side by side, a space apart (*BB 20 SMA 2 82,845.79 89,310.32 76,381.25*). Rows over the price chart sit under the bar's values, one under the next; an indicator in its own pane has its row at the pane's top, always on a faint backing in the chart's colour so a line near the top doesn't run through it.

While the pointer (or the keyboard) is on a row, the row sits on a rounded backing (`#1F1F1F` at 85% on a dark chart) and its buttons show after the value:

| Button | Does |
|---|---|
| Eye | hides the indicator, or shows it again (`setIndicatorVisible`). A hidden indicator keeps its row, its dash and text faint (45%), and the eye is crossed out. |
| Gear | opens its [settings](indicator-settings.md) (`openIndicatorSettings`). |
| `{ }` | opens its code in the [script editor](script-editor.md): a built-in's script read-only, with **Edit** and **Save as copy**; a saved script's, to edit. For an indicator made with `createCustomIndicator` it shows the function you gave it, read-only, in a window like the settings with a **Copy** button, as the page has it (minified if your build minifies it); so it does for every indicator with `indicatorMenu.editor: false`. A function whose text the browser won't give (a bound or built-in function) has no `{ }`. |
| × | removes it (`removeIndicator`). |

On a touch screen the buttons show without a hover. Which buttons, and when, is the `indicator` group of [`controls`](controls.md); `controls: { indicator: false }` leaves them out. The legend's own options (names, inputs, values) are under `legend` in [Configuration](configuration.md#legend).

## Indicators from a script

```ts
const id = await chart.createScriptIndicator(`
const length = input.int("length", "Length", 20, { min: 1 });
plot(ta.sma(close, length), { name: "SMA" });
`, { name: 'My average', pane: 'main' })
```

An indicator can be written in the script language the built-ins are written in, and runs as they do: in the script engine's workers, recalculated when bars load and on live updates. `createScriptIndicator(source, { name?, params?, pane? })` checks it, saves it to the page's list of scripts and adds it, and resolves with its id; it rejects with a `ScriptCompileError` (`message`, `line`, `column`) when it doesn't compile. Its settings show the inputs it declares. The viewer writes and keeps such scripts in the [script editor](script-editor.md), on the indicator popup's Custom tab; `getCustomScripts`, `saveCustomScript` and `removeCustomScript` work on the same list, and `chart.createIndicator('script:' + id)` adds one.

## Custom indicators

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
