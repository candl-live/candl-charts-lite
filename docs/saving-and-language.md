# Saving a chart, and its language

[← All docs](README.md)

## Saving and restoring a chart

`chart.getState()` gives everything about a chart that a page would want back next time, as plain JSON:

- the symbol and period;
- the theme, the styles, the legend and the crosshair;
- the indicators, with their inputs, pane, line colours and whether they show;
- this symbol's drawings;
- the time window shown.

Keep it wherever you like: `localStorage`, a file, your server. `chart.setState(state)` puts it back.

```ts
// Leaving the page
localStorage.setItem('my-chart', JSON.stringify(chart.getState()))

// Next time, after setDataLoader
const saved = localStorage.getItem('my-chart')
if (saved) chart.setState(JSON.parse(saved))
```

- The bars load through the chart's data loader, as for any change of symbol or period. The time window is put back once the first bars are in.
- The chart's indicators are replaced by the saved ones.
- A custom indicator comes back only if `createCustomIndicator` made it again on this page first, since its function isn't part of the JSON. One that wasn't made again is left out, with a console warning.
- An indicator from a script (named `script:<id>`) comes back while its script is in the page's [saved scripts](script-editor.md#saved-scripts): the script itself is kept by that list, not in the JSON.
- The second argument leaves parts out. Each part is put back unless set to `false`:

  ```ts
  chart.setState(saved, { symbol: false, period: false })   // keep what the chart shows, bring back the rest
  ```

  The parts are `symbol`, `period`, `look` (theme, styles, legend, crosshair), `indicators`, `drawings` and `visibleRange`.

- `setState` throws a `TypeError` for anything that isn't what `getState` gave, and for a state from a later version of the package.
- A [workspace](workspace.md#keeping-the-desktops) keeps every chart's state itself, in each desktop, in the browser or through your own hooks.

## The language

`setLocale` sets the language every chart on the page writes in: how numbers are written, the names of the months and days, and the chart's own words. It is one setting for the whole page. Charts already on the page redraw in it at once.

```ts
import { setLocale } from 'candl-charts-lite'

setLocale({ locale: 'de-DE' })                         // 1.234,50 · März · Mo
setLocale({ locale: 'de-DE', words: { volume: 'Volumen', zoomIn: 'Vergrößern' } })
setLocale({})                                          // back to English
```

- **`locale`** is a language tag the browser knows (`'de-DE'`, `'fr'`, `'ja-JP'`…). Numbers get its decimal mark and thousands separator, and the time axis and crosshair get its month and day names. A tag the browser doesn't know keeps `en-US`, with a console warning.
- **`words`** replaces any of the chart's own words. The rest stay in English. These are:
  - the legend's letters: `legendOpen`, `legendHigh`, `legendLow`, `legendClose`, `legendVolume`;
  - the card shown when the mouse is held on a bar: `open`, `high`, `low`, `close`, `volume`, `change`, `changeFromOpen`, `range`, `compact`, `vsPrevious`, `bar`, `barUp`, `barDown`;
  - the buttons' names: `zoomIn`, `zoomOut`, `scrollLeft`, `scrollRight`, `resetView`, `chartView`, `movePaneUp`, `movePaneDown`, `removeIndicator`, `indicatorSettings`, `indicatorSource`, `showIndicator`, `hideIndicator`, `indicator`, `collapsePane`, `expandPane`, `maximizePane`, `restorePane`;
  - the spinner: `loading`;
  - the top bar and the indicator menu: `topBar` (the bar's name), `periods` (the period buttons' group), `indicators`, `darkTheme`, `screenshot`, `searchIndicators`, `favorites`, `onTheChart`, `noIndicatorsFound`, `noIndicatorsOnChart`, `editInputs`, `closeMenu`, `fullscreen`, `exitFullscreen`, and every word whose name starts `period…` (the time frame menu: `periodMinute`, `periodMinutes`, …, `periodAdd`), `chartType…` (the chart type menu and each type's name), `screenshot…` (the picture menu: `screenshotDownload`, `screenshotCopy`, `screenshotOpen`);
  - the [bottom bar](bottom-bar.md): `bottomBar`, and the words starting `range…` and `goTo…`;
  - the right bar: `rightBar`, `layers`, and the words starting `layers…` (`layersDrawings`, `layersIndicators`, `layersEmpty`, `layersShow`, `layersHide`, `layersLock`, `layersUnlock`, `layersRemove`);
  - a [workspace](workspace.md#words): the words starting `layout…` (the layout menu, Sync in layout, each layout's name as `layoutName2h`, `layoutName2_1`…) and `desktop…` (the desktops menu);
  - the [indicator popup](indicator-popup.md): the words starting `popup…` (its [script editor](script-editor.md)'s start `popupScript…`: `popupScriptSave`, `popupScriptSaveAdd`, `popupScriptDuplicate`, `popupScriptDelete`, `popupScriptEdit`, `popupScriptCopy`, `popupScriptRevert`, the notes such as `popupScriptSaved` and `popupScriptReady`…), and an [indicator's settings](indicator-settings.md): the words starting `inputs…`.

  Their English comes with the bars' chunks, so `getLocale().words` lists these only once they are set.
- Indicator names and categories, and drawing-tool names, stay as they are.

`getLocale()` returns `{ locale, words }` as set now.
