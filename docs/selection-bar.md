# The bar over a selection

[← All docs](README.md)

When a drawing is selected (a click on it, or right after it is placed) a bar floats over the chart, as on candl.live: a grip, the drawing's colours, its line width and style, the tool's own switches, then Settings, Lock, Delete and More. An indicator picked on the chart (a click on its line) gets a shorter bar: the grip, Settings, Show / Hide, Remove and More. A press on empty chart lets the selection go, and the bar with it. It is on by default.

```ts
init('chart', { candlKey: CANDL_KEY, drawings: { toolbar: true } })          // the bar shows on a selection
init('chart', { candlKey: CANDL_KEY, drawings: {}, selectionBar: false })     // no bar
```

| Option | What it sets | Default |
|---|---|---|
| `selectionBar` | The bar over a selected drawing or indicator | `true` |

## A drawing's bar

Left to right, what the drawing's tool has:

- **The grip** (six dots): drag it to move the bar. It stays inside the chart, clear of the [drawing sidebar](drawing-tools.md) where there is room (8 px from every edge), and it stays where it was left for the next selection (this browser remembers it).
- **The colours**: a box in the line's colour, then the fill's and the text's (a box with a T) where the tool has them. A press opens the drawings' palette under it: its 40 colours and, for a line or a fill, an opacity slider. A pick applies at once; Done, Escape or a press outside close it.
- **The width** (`1 px` … `4 px`, round again) and **the style** (Solid, Dashed, Dotted), a press each; a text tool's **font size** likewise.
- **The tool's switches**, for tools that have them on the bar (a box's middle line, for example); pressed while on.
- **Settings**: the [drawing settings window](drawing-settings.md), in the bar's place.
- **Lock** (pressed while locked) and **Delete**.
- **More**: the drawing's [right-click menu](context-menus.md).

With several drawings selected, a change goes to each of them that has that part.

## An indicator's bar

The grip, **Settings** (the indicator's settings window, `openIndicatorSettings`), **Show / Hide** (`setIndicatorVisible`), **Remove** (`removeIndicator`) and **More** (the indicator's right-click menu). candl.live itself shows no bar for an indicator, only its line's markers; the package adds this one so an indicator's settings are a press away.

## How it changes the chart

Every press goes through the chart's own methods, so `getState`, the events and `onChange` see it as they would a call: `setDrawingStyle` for colours, width, style and switches (see [the drawing settings](drawing-settings.md#getdrawingstyle-and-setdrawingstyle)), `setDrawingLocked`, `removeDrawing`, `setIndicatorVisible`, `removeIndicator`. Each change is a step `undoDrawing` takes back.

## The keyboard and screen readers

The bar is a toolbar named for the drawing (its tool's name, or "Selection" for an indicator); Tab reaches it, and the left and right arrows, Home and End move along it. Every button has a name and a tooltip; Lock and the switches say whether they are on. Presses, the wheel and keys on the bar never reach the chart. On a narrow chart the bar scrolls sideways.

## Its words and what is fetched

Its words are the page's language ([setLocale](saving-and-language.md#the-language)): their names start with `float` (`floatWidth: '{width} px'`, `floatSolid`, `floatSettings`, `floatLock`, `floatDelete`, `floatMore`…). The tools' own switch names are the tools'.

It is a chunk of its own (about 8 kB gzipped, with the shared menu and window code another 8 kB), fetched the first time something is selected, and in candl-charts only once the CANDL_KEY has verified.
