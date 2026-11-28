# Buttons on the chart

[← All docs](README.md)

Moving the pointer near the bottom middle of the chart shows zoom out, zoom in, scroll left, scroll right and reset. Moving it over an indicator pane shows that pane's move up, move down, remove, collapse and maximize buttons, at its top right. Both sets can be set when the chart is made, or changed later:

```ts
const chart = init('chart', {
  controls: {
    main: { show: 'hover', buttons: ['zoomOut', 'zoomIn', 'reset'] },
    pane: { show: 'always', buttons: ['remove', 'maximize'] },
  },
})!

// later: your own buttons among the built-in ones, or none at all
chart.setControls({
  main: {
    buttons: ['zoomIn', 'zoomOut', {
      title: 'Dark theme',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
      onClick: ({ chart }) => chart.setTheme('dark'),
    }],
  },
  pane: false,
})
```

- `indicator`: the buttons after each indicator's row in the legend, as on candl.live: `visibility` (an eye: hide or show, with `setIndicatorVisible`), `settings` (a gear: its [settings](indicator-settings.md)), `source` (`{ }`: its code in the [script editor](script-editor.md), a built-in's read-only; an indicator from a function's, read-only, see [Indicators](indicators.md#its-row-in-the-legend)) and `remove` (×). That is the default set, in that order; `buttons` trims or reorders it, e.g. `buttons: ['visibility', 'remove']`. They show while the pointer (or the keyboard) is on the row, and always on a touch screen.
- `main`, `pane` and `indicator` each take `show` (`'hover'`, the default, `'always'` or `'never'`) and `buttons` (in the order given). `false` hides the group.
- Built-in main buttons: `zoomOut`, `zoomIn`, `scrollLeft`, `scrollRight`, `reset`. Built-in pane buttons: `moveUp`, `moveDown`, `remove`, `collapse`, `maximize`. Built-in indicator buttons: `visibility`, `settings`, `source`, `remove`.
- A button of your own is `{ icon, title, onClick }`. `icon` is SVG markup, or an SVG element, drawn in the buttons' colour (`currentColor`). Before it goes on the page, scripts, event handlers (`onclick`…), links, `foreignObject` and anything that loads from another address are taken out of it; a button whose `icon` is neither markup nor an element is left out with a console warning. `onClick` gets `{ chart }` on the main bar and `{ chart, indicatorId }` on a pane or an indicator's row.
- In `setControls`, a group you leave out stays as it was. Touch screens don't show the main and pane hover buttons (`'always'` ones still show); an indicator row's buttons show there without a hover, 28 px and 6 px apart so a finger hits the one it means.
- An indicator row's buttons are one Tab stop per row: Left and Right (Home, End) go along the row, Up and Down to the same button on the row above or below. A row under the keyboard shows its buttons as it does under the pointer. Their names are the chart's words (`hideIndicator`, `showIndicator`, `indicatorSettings`, `indicatorSource`, `removeIndicator`; see [Saving and language](saving-and-language.md)).
- `priceAxis`: the buttons at the foot of the price axis. `auto` fits the price scale to the bars in view again (it is lit while the scale fits on its own and goes out once you drag or zoom the axis; pressed while lit, it holds the range shown, as the axis menu's Auto does), `log` switches the scale between linear and logarithmic, and `percent` (off by default) shows prices as a percentage of the first bar in view. Its `show` defaults to `'always'`: the buttons stay in view. `'hover'` shows them only while the pointer is over the price axis, and `false` or `'never'` hides them.
- Holding the mouse on a bar for half a second (without moving) shows its details in a card beside the pointer: open, high, low, close, change, range and volume, or on a volume bar its volume and change from the bar before. Moving away, clicking or scrolling closes it. `controls: { barDetails: false }` (or `setControls({ barDetails: false })`) turns it off.
