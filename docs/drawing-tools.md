# Drawing tools

[← All docs](README.md)

63 drawing tools: lines, channels and pitchforks, Fibonacci and Gann tools, chart patterns and Elliott waves, positions and ranges, shapes and markers. Arm one from code; the next clicks on the chart place it.

```ts
const chart = init('chart', {
  drawings: {
    toolbar: true,             // the drawing sidebar down the chart's left edge
    tools: ['trend-line', 'horizontal-line', 'fibonacci-retracement', 'rectangle'], // which may be used; default all
    magnet: 'weak',            // points (and the crosshair) snap to the nearest open, high, low or close: 'off' (default), 'weak' or 'strong'
    keyboard: true,            // Escape, Delete, Enter, Ctrl/Cmd+Z and +Shift+Z (or +Y) while the chart has focus
    onToolChange: (tool) => {},   // a tool was armed, or went back to null after a drawing was placed
    onChange: () => save(chart.exportDrawings()),  // the drawings changed
  },
})!

chart.setDrawingTool('trend-line')   // the next clicks draw a trend line; null puts the pointer back
chart.getDrawingTool()               // 'trend-line', or null
chart.getDrawings()                  // [{ id, type, name, visible, locked }, ...]
chart.setDrawingVisible(id, false)
chart.setDrawingLocked(id, true)
chart.removeDrawing(id)
chart.clearDrawings()
chart.undoDrawing(); chart.redoDrawing()

const saved = chart.exportDrawings()  // JSON: keep it wherever you like
chart.importDrawings(saved)           // and give it back later
```

- The drawing tools are fetched when the chart is given the `drawings` option, when a drawing call is made, or when its symbol has saved drawings (see [What a page downloads](loading.md)). Without any of those, nothing is fetched and the chart fills its element.
- `toolbar: true` puts a drawing sidebar down the chart's left edge (the chart draws to its right): the pointer, a button for each group of tools showing the last one used from it (click it to arm that tool; click it again, or its corner mark, for the group's list), measure, then the magnet and lock, hide and remove all. It shows only the tools in `tools`, and follows the theme. With `toolbar: false` (the default) there is no sidebar and the chart starts at the element's left edge.
- A tool is placed by a press and a drag, by a click for each point, or freehand, as `getSupportedDrawingTools()` says for each (`placement`). An open-ended one (a path, a polyline) finishes on a double-click or Enter.
- Once placed, a drawing is selected: drag it or its handles to move it, press Delete to remove it. Clicking a drawing selects it.
- Drawings can go on indicator panes too, against the pane's own scale.
- Each symbol keeps its own drawings, by its `ticker`. They're kept in memory for the page's life (two charts on the same ticker share them); `exportDrawings` and `importDrawings` are how a host saves them.
- Not there yet: text tools (text, notes, callouts and the like need a text editor), a style panel for a drawing, and creating a drawing from points in code.

| Group | Tools |
|---|---|
| Lines (17) | `trend-line`, `parallel-channel`, `vertical-line`, `horizontal-line`, `ray`, `extended-line`, `horizontal-ray`, `info-line`, `cross-line`, `trend-angle`, `disjoint-channel`, `flat-channel`, `regression-channel`, `pitchfork`, `schiff-pitchfork`, `modified-schiff-pitchfork`, `inside-pitchfork` |
| Fibonacci (10) | `fibonacci-retracement`, `fibonacci-extension`, `fibonacci-time-zones`, `gann-fan`, `gann-box`, `fibonacci-speed-fan`, `fibonacci-channel`, `fibonacci-circle`, `fibonacci-time-extension`, `fibonacci-wedge` |
| Patterns (11) | `elliott-impulse`, `elliott-corrective`, `elliott-triangle`, `elliott-double-combo`, `elliott-triple-combo`, `abcd-pattern`, `xabcd-pattern`, `cypher-pattern`, `head-and-shoulders`, `three-drives`, `triangle-pattern` |
| Positions (9) | `long-position`, `short-position`, `price-range`, `date-range`, `date-price-range`, `sigma-tape`, `forecast`, `bars-pattern`, `ghost-feed` |
| Smart (3) | `anchored-vwap`, `smart-level`, `volume-xray` |
| Shapes (10) | `rectangle`, `rotated-rectangle`, `ellipse`, `circle`, `triangle`, `arc`, `curve`, `polyline`, `arrow-line`, `brush` |
| Annotations (3) | `price-label`, `arrow-marker-up`, `arrow-marker-down` |
