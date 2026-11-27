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

- `indicator`: the buttons after each indicator's row in the legend, while the pointer is on the row: `visibility` (hide or show), `settings` (opens its [settings](indicator-settings.md), as on candl.live) and `remove`.
- `main`, `pane` and `indicator` each take `show` (`'hover'`, the default, `'always'` or `'never'`) and `buttons` (in the order given). `false` hides the group.
- Built-in main buttons: `zoomOut`, `zoomIn`, `scrollLeft`, `scrollRight`, `reset`. Built-in pane buttons: `moveUp`, `moveDown`, `remove`, `collapse`, `maximize`. Built-in indicator buttons: `visibility`, `settings`, `remove`.
- A button of your own is `{ icon, title, onClick }`. `icon` is SVG markup, or an SVG element, drawn in the buttons' colour (`currentColor`). Before it goes on the page, scripts, event handlers (`onclick`…), links, `foreignObject` and anything that loads from another address are taken out of it; a button whose `icon` is neither markup nor an element is left out with a console warning. `onClick` gets `{ chart }` on the main bar and `{ chart, indicatorId }` on a pane or an indicator's row.
- In `setControls`, a group you leave out stays as it was. Touch screens don't show hover buttons; `'always'` ones still show.
- `priceAxis`: the buttons at the foot of the price axis. `auto` fits the price scale to the bars in view again (it is lit while the scale fits on its own and goes out once you drag or zoom the axis), `log` switches the scale between linear and logarithmic, and `percent` (off by default) shows prices as a percentage of the first bar in view. Its `show` defaults to `'always'`: the buttons stay in view. `'hover'` shows them only while the pointer is over the price axis, and `false` or `'never'` hides them.
- Holding the mouse on a bar for half a second (without moving) shows its details in a card beside the pointer: open, high, low, close, change, range and volume, or on a volume bar its volume and change from the bar before. Moving away, clicking or scrolling closes it. `controls: { barDetails: false }` (or `setControls({ barDetails: false })`) turns it off.
