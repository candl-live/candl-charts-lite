# Drawing settings

[← All docs](README.md)

A drawing's settings window, candl.live's: Settings on the [bar over a selection](selection-bar.md), or Settings… in the drawing's right-click menu, opens it in the bar's place. The chart stays usable beside it.

- **The head**: the drawing's name and × (Cancel). Drag the head to move the window.
- **The tabs** its tool has: **Inputs**, **Style** (lines, fills, switches, lists), **Text**, then **Coordinates** (each point's price, and its date from daily bars up or date and time on the chart's clock) and **Visibility** (Ticks, Seconds to Months each with its range, Ranges; the chart's own kind of interval is marked).
- **Cancel** and **Ok**. Every change shows on the chart at once. Ok (or Enter in a field) keeps them all, as one step `undoDrawing` takes back; Cancel, × and Escape put the drawing back as it was. Letting the drawing go, or removing it, closes the window and keeps what was changed.

A swatch opens the drawings' palette (40 colours, and an opacity slider for a line or a fill). A price or a time that can't be used is named in a line under the fields, and isn't applied.

The keyboard: the selected tab has focus when the window opens; left and right move between tabs; Tab goes through the fields; Escape cancels. The window is a dialog named "<tool> settings", each field named for screen readers. Below 720 px it centres on the chart.

The names of a tool's settings (Line, Extend, Middle point…) are the tool's, as its name is. The window's own words go through [setLocale](saving-and-language.md#the-language): their names start with `settingsDrawing` (`settingsDrawingStyle`, `settingsDrawingCoordinates`, `settingsDrawingCancel`, `settingsDrawingOk`, `settingsDrawingBadPrice`…).

## getDrawingStyle and setDrawingStyle

The window works through two methods a page can use too:

```ts
const style = chart.getDrawingStyle(id)
// e.g. for a trend line:
// { line: { color: '#2962ff', width: 1, style: 'solid', opacity: 1, left: 'normal', right: 'normal' },
//   extend: 'none', 'middle-point': false, 'price-labels': false, stats: [], 'stats-position': 'right', 'always-show-stats': false,
//   'text-style': { color: '#2962ff', size: 14, bold: false, italic: false, vertical: 'top', horizontal: 'center' }, text: '',
//   points: [{ time: 1767231600000, price: 100 }, { time: 1767237600000, price: 104 }],
//   visibility: { ticks: true, ranges: true, seconds: { on: true, min: 1, max: 59 }, ..., months: { on: true, min: 1, max: 12 } } }

chart.setDrawingStyle(id, { line: { ...style.line, width: 3, style: 'dashed' } })
chart.setDrawingStyle(id, { points: [{ price: 101.5 }] })                                  // move the first point's price
chart.setDrawingStyle(id, { visibility: { ...style.visibility, hours: { on: false, min: 1, max: 24 } } })
```

| Method | What it does |
|---|---|
| `getDrawingStyle(id)` | The drawing's settings by name, as its settings window shows them, with `points` (where it has points) and `visibility`. `null` for no such drawing, or before the drawing tools have loaded |
| `setDrawingStyle(id, style)` | Changes the settings named; the rest stay. Each value as `getDrawingStyle` gives it (`points` may give only the parts that change, `{ time }` or `{ price }`). One step `undoDrawing` takes back. `false`, with a console warning and nothing changed, for a setting the tool doesn't have or a value it can't take |

What a drawing has depends on its tool: read `getDrawingStyle` for the names. `setDrawingStyle` goes through the same checks as the window, so a colour must be a colour, a width 1 to 4, a choice one of the tool's.

## What is fetched

The window is a chunk of its own (about 7 kB gzipped), fetched the first time it opens; it uses the bar's shared code. The drawing tools themselves must have loaded (they have, if a drawing is selected).
