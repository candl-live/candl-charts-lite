# The indicator popup

[← All docs](README.md)

candl.live's indicator window, for adding indicators: a window over the chart with every built-in indicator, a search, favourites, and on its Custom tab the [script editor](script-editor.md) (scripts of your own, and the indicators made with `createCustomIndicator`). The top bar's Indicators button opens and closes it; `openIndicatorMenu()` opens it with or without the top bar, and `closeIndicatorMenu()` closes it.

```ts
const chart = init('chart', {
  topBar: true,
  indicatorMenu: {
    favorites: ['VOL', 'MA', 'RSI'],   // starred until the viewer stars their own
    exclude: ['ZIGZAG'],               // or include: [...] for only those
    custom: true,                      // the Custom tab lists indicators made with createCustomIndicator
    editor: true,                      // the Custom tab is the script editor
  },
})!

myButton.addEventListener('click', () => chart.openIndicatorMenu())
chart.on('indicatorChange', ({ type, id, name }) => save(chart.getState()))
```

| Option | What it sets | Default |
|---|---|---|
| `indicatorMenu.include` | Only these built-ins are listed (names or aliases, any case) | all of them |
| `indicatorMenu.exclude` | These built-ins are not listed | none |
| `indicatorMenu.favorites` | The favourites before the viewer stars any, in this order | none |
| `indicatorMenu.custom` | The Custom tab lists the indicators made with `createCustomIndicator` on this page | `true` |
| `indicatorMenu.editor` | The Custom tab is the [script editor](script-editor.md), and a legend row's `{ }` opens it | `true` |
| `indicatorMenu.scripts` / `storeScripts` / `onScriptsChange` | The saved scripts to start with; whether they are kept in `localStorage` (`candl-charts.scripts.v1`); told the list when it changes. See [Saved scripts](script-editor.md#saved-scripts) | none / `true` / none |

## What it holds

- **Two tabs.** Built-ins, and Custom (`{ } Custom`): the [script editor](script-editor.md), with the saved scripts and the indicators made with `createCustomIndicator` down its left. With `editor: false`, Custom lists only the `createCustomIndicator` ones (with `custom: false`, none).
- **A search box**, with how many indicators are on the chart (`2 active`) and **Clear all** beside it. Clear all asks first: its second press (it then says *Remove all?*) removes every indicator (`removeIndicator`).
- **Favourites**, then **All indicators**, each a section that folds, with its count. All indicators lists the most used first (moving averages, RSI, MACD, volume, Bollinger Bands, VWAP…), then the rest in the catalogue's order. Each row is a badge with the indicator's short name, its full name and, under it, its category (or *No inputs*), and `×2` when it is on the chart twice.
- **A star** on each built-in's row: a press makes it a favourite, or not. The viewer's stars are kept in this browser (`localStorage`, key `candl-charts.indicator-favourites.v1`); until they star one, the `favorites` option's are shown.
- A press on a row adds that indicator (`createIndicator`, so `indicatorChange` fires) and keeps the window open for more.
- **While searching**, one list of results replaces the sections, ranked: exact names first, then names that start with what was typed, then full names with a word that does, then the rest. *No indicators match "…"* when none does.

Changing an indicator already on the chart is in its [settings](indicator-settings.md), opened from its legend's right-click menu, the bar over it when it is selected, or the Layers panel.

## The keyboard and screen readers

Focus goes to the search box when it opens (to the code, when a legend row's `{ }` opened it on the Custom tab; the editor's keys are in [The script editor](script-editor.md#the-keyboard-and-screen-readers)). Down moves into the rows, Up and Down move between them, and Enter (or Space) adds the one in focus; Up from the first row goes back to the search. Enter in the search box adds the top match. Left and Right move between the tabs. Escape closes it and gives focus back to where it was (the top bar's button); a press on the backdrop closes it too. Tab stays inside the window. The window follows the chart's size while open: it becomes a sheet when the chart narrows past 600 px.

It is a dialog (`aria-modal`) named *Indicators*; the tabs are a tab list, each section's header a button saying whether it is open (`aria-expanded`), each row a button named *Add Relative Strength Index*, each star a toggle button (`aria-pressed`) named *Add Relative Strength Index to favourites*.

## Its look

The window is candl.live's: at most 760 by 680 px, 16 px in, on a dimmed and blurred backdrop over the chart, 24 px below the top bar. The search is 32 px high; the sections sit in a lightly tinted box; rows are 48 px high in two columns, each with a 46 by 30 px badge. On a chart narrower than 600 px it is a sheet across the bottom, the chart's full width, in one column.

Its words go through `setLocale` (their names start `popup…`: `popupTitle`, `popupSearch`, `popupActive`, `popupClearAll`, `popupFavourites`, `popupAll`, …); see [The language](saving-and-language.md#the-language). Indicator names and categories stay as they are.

## What is fetched

It is a chunk of its own (about 8 kB gzipped), fetched the first time it opens. The script editor is another (about 12 kB), fetched when the Custom tab first shows.
