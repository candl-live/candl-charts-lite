# Right-click menus

[← All docs](README.md)

A right-click (or a long press where the browser turns one into a `contextmenu`) on the chart opens a menu, as on candl.live. Which menu depends on what is under the pointer:

| Where | Menu | Items (ids for `exclude`) |
|---|---|---|
| The chart's background, or an indicator pane away from its line | **Chart** | Reset chart view (`resetView`); Copy price … (`copyPrice`), Paste (`paste`); Lock vertical cursor line by time (`lockCursor`); Object tree (`objectTree`); Remove *n* drawings (`removeDrawings`), Remove *n* indicators (`removeIndicators`); Settings… (`settings`) |
| The price axis | **Price scale** | Auto (fits data to screen) (`auto`), Lock price to bar ratio (`lockRatio`), Scale price chart only (`mainOnly`), Invert scale (`invert`); Regular, Percent, Indexed to 100, Logarithmic (`regular`, `percent`, `indexed`, `log`); Labels › (`labels`), Lines › (`lines`); More settings… (`moreSettings`) |
| A drawing (it is selected first) | **Drawing** | Visual order › (`visualOrder`), Visibility on intervals › (`intervals`); Clone (`clone`), Copy (`copy`); Lock or Unlock (`lock`), Hide (`hide`), Delete (`delete`); Settings… (`drawingSettings`) |
| An indicator's line, or its row in the legend | **Indicator** | Move to › Main chart / Pane below main chart (`moveTo`); Hide or Show (`visibility`), Settings… (`indicatorSettings`); Remove (`remove`) |
| The time axis | none | candl.live has no menu there either; the browser's own menu doesn't open |

What each item does:

- **Reset chart view** puts the zoom and scroll back to the start, as the reset button does.
- **Copy price** copies the price under the pointer (only over the price chart), written as the price axis writes it.
- **Paste**, **Lock vertical cursor line by time**, **Clone** and **Copy** work on the drawings; they are listed once the drawing tools have loaded.
- **Object tree** opens the right bar's Layers panel (`setRightBar({ show: true, open: 'layers' })`).
- **Remove *n* drawings** and **Remove *n* indicators** count what they take: locked drawings stay.
- **Settings…** opens the [chart settings](chart-settings.md); **More settings…** opens them on Scales and lines.
- The price axis's **Labels** (last price, high and low, indicators' values, countdown) and **Lines** (price line, high and low lines) switch the matching [styles](styles.md) with `setStyles`; the scale's mode and Auto are the price axis's own, as its A and L buttons.
- A drawing's **Lock**, **Hide** and **Delete** call `setDrawingLocked`, `setDrawingVisible` and `removeDrawing`; its **Settings…** opens the [drawing settings](drawing-settings.md).
- An indicator's **Move to**, **Hide** and **Remove** call `updateIndicator(id, { pane })`, `setIndicatorVisible` and `removeIndicator`; its **Settings…** opens the [indicator settings](indicator-settings.md).

Left out, as they are candl.live's own: alerts, chart templates, rename, groups of drawings, the trading rows.

## Options

```ts
init('chart', { contextMenu: false })   // no menus (the browser's own still doesn't open on the chart)

init('chart', {
  contextMenu: {
    priceAxis: false,                          // no price axis menu
    exclude: ['copyPrice', 'objectTree'],      // these items nowhere
  },
})
```

| Option | What it sets | Default |
|---|---|---|
| `contextMenu` | `true`, `false`, or the object below | `true` |
| `contextMenu.chart` | The chart's own menu | `true` |
| `contextMenu.priceAxis` | The price axis's menu | `true` |
| `contextMenu.drawing` | A drawing's menu | `true` |
| `contextMenu.indicator` | An indicator's menu | `true` |
| `contextMenu.exclude` | Items left out of every menu, by the ids in the table above | `[]` |

## The keyboard and screen readers

A menu takes focus when it opens: up and down move through its items, Home and End go to the first and last, right opens a submenu and left closes it, Enter or Space picks, Escape closes it (one level at a time) and Tab closes it. A press outside, a scroll of the window or the window losing focus closes it. Each menu is a `role="menu"` named for what it is ("Chart", "Price scale", "Drawing", "Indicator"); its items are `menuitem`, `menuitemcheckbox` or `menuitemradio`, a switch says whether it is on, and an item with a submenu says it has one.

A menu goes inside the chart's container, so it shows in full screen too, and it keeps inside the window: near an edge it opens to the left or above.

## Its words

The menus' words are the page's language: `setLocale({ words: { menuResetView: 'Ansicht zurücksetzen' } })`. Their names start with `menu`; the English list is in `src/api/ui/words.ts`. A word with `{price}` or `{count}` keeps that placeholder.

## What is fetched

The menus are a chunk of their own (about 3 kB gzipped, with the shared menu and dialog parts in another of about 8 kB), fetched on the first right-click.
