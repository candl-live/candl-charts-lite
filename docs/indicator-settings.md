# Indicator settings

[← All docs](README.md)

An indicator's settings dialog, candl.live's: its inputs, the colours of its lines, and whether it shows. Every change shows on the chart at once and is made with the chart's own methods, `updateIndicator` and `setIndicatorVisible`, so `getIndicators()`, `getState()` and the `indicatorChange` event always say what the chart has. **Cancel** (or ×, or Escape) puts back what it opened with; **Ok** keeps it.

```ts
const id = chart.createIndicator('RSI')!
chart.openIndicatorSettings(id)
```

It opens from:

- `chart.openIndicatorSettings(id)`, with the id `createIndicator` returned (nothing happens for an id the chart doesn't have);
- the gear on the indicator's row in the legend (see [Indicators](indicators.md#its-row-in-the-legend));
- an indicator's right-click menu (on its line or its legend row): *Settings…*;
- the bar over a selected indicator: its settings button;
- the [Layers panel](top-bar.md#the-right-bar): the gear on the indicator's row, a double-click on the row, or Enter on it.

## Its tabs

| Tab | What it holds | Applied with |
|---|---|---|
| Inputs | Each input the indicator's script has, by its name in the script (*RSI Length*, *Source*): a number field (kept to the input's limits, whole numbers where it counts bars), or a drop-down where the input is a choice (*Source: Close, Open…*, *Off / On*) | `updateIndicator(id, { params })` |
| Style | Each line the indicator draws, with its colour: a press opens candl.live's palette (40 colours, a hex field, Default) | `updateIndicator(id, { colors: { [line]: colour } })` |
| Visibility | *Show on the chart* | `setIndicatorVisible(id, on)` |

- A number that isn't one (an empty field) is put back; one past its limits is taken at the limit. Enter in a field takes it, as leaving it does.
- **Defaults ▾ ▸ Reset settings** sets every input back to the script's default.
- The tab last used is the one it opens on next.
- Before the indicator's script has loaded (the first moments after it is added), the Inputs tab lists its inputs by key, and the Style tab says its lines show once it has run.
- An indicator removed while its settings are open closes them.

## The keyboard and screen readers

Focus goes to the tab in use. Left and Right move between the tabs, Tab through the fields and buttons (it stays inside the window), a drop-down opens with Enter or Space and is a menu (Up, Down, Enter, Escape). Escape cancels; focus goes back to where it was. It is a dialog (`aria-modal`) named for the indicator (*Relative Strength Index*); each colour button is named *RSI colour*.

## Its look

candl.live's: 440 px wide on the panel's own ground (`#262626` in dark) with a 1 px border, 16 px in; the short name small above the full name; rows 40 px high with 32 px fields 172 px wide; Cancel quiet and Ok in the accent. It sits over the chart without dimming it. On a phone it takes the chart's width less 36 px.

Its words go through `setLocale` (their names start `inputs…`: `inputsTabInputs`, `inputsTabStyle`, `inputsTabVisibility`, `inputsShown`, `inputsDefaults`, `inputsReset`, `inputsCancel`, `inputsOk`, …). Input and line names are the indicator's own.

## What it can't do

What the chart's methods don't take isn't offered: a line's width, style and visibility on its own, the precision of its values, its labels on the price scale, and showing it only on some periods (candl.live's Visibility tab); there is no "Save as default" or script editing.

## What is fetched

The dialog is a chunk of its own (about 11 kB gzipped, with the palette and the menu), fetched the first time one opens.
