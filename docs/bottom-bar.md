# Bottom bar

[← All docs](README.md)

A bar under the chart, 32 px high: at the left the range buttons (1D, 5D, 1M, 3M, 6M, YTD, 1Y, 5Y, All) and a calendar button, Go to; at the right the time now in UTC (`15:49:54 UTC`), ticking on the second. The chart draws above it. It is off by default.

```ts
const chart = init('chart', {
  bottomBar: true,   // every range, Go to and the clock
})!

// or, part by part: each range switches to a period your data loader answers
init('chart', {
  bottomBar: {
    ranges: {
      '1D': null,                         // no 1D button
      '1M': { span: 1, type: 'hour' },    // 1M in 1-hour bars
      All: { span: 1, type: 'month' },
    },
    goTo: true,
    clock: false,
  },
})

chart.setBottomBar({ ranges: { '5D': { span: 15, type: 'minute' } } })   // adds to the ranges given before
chart.setBottomBar(false)                                                // hide it
chart.getBottomBar()                                                     // { show, ranges, goTo, clock }
```

| Option | What it sets | Default |
|---|---|---|
| `bottomBar` | `true`, `false`, or `{ show, ranges, goTo, clock }`; an object shows it unless it says `show: false` | `false` |
| `bottomBar.ranges` | The period each range button switches to, by range; `null` leaves the button out. Ranges not named keep their default. `getBottomBar()` gives the ranges you set | 1D 1m, 5D 5m, 1M 30m, 3M 1h, 6M 4h, YTD 1D, 1Y 1D, 5Y 1W, All 1W |
| `bottomBar.goTo` | The calendar button | `true` |
| `bottomBar.clock` | The time now in UTC, at the right | `true` |

- **A range button** switches the chart to its period (`setPeriod`, unless the chart is on it already), waits for those bars, then shows that span ending with the latest bar: 1D the last day, 5D five days, 1M one month, 3M, 6M, 1Y and 5Y as many months and years, YTD from the 1st of January (UTC) of the latest bar's year, and All every bar loaded (as far out as the chart zooms). The button stays marked until the chart is scrolled or zoomed by hand or another range is picked. Its tooltip says what it does: "5 days in 5 minutes bars". A span reaching past the bars loaded shows what there is; scrolling back then loads older bars as usual. Give each range a period your data loader answers: a range set to anything else is left out, with a console warning.
- **Go to** opens a small dialog above the button with a date (and a time, on a chart of seconds, minutes or hours), read as UTC. Go to (or Enter) scrolls the chart there, the zoom kept, the date in the middle; a date before the first bar loaded goes to the first bar, which starts the view, and one after the last goes to the last. It doesn't ask the data loader for anything; the usual paging at the edge of what is loaded still applies. Escape, or a press outside, closes it.
- **The clock** is the computer's clock in UTC, in 24 or 12 hours as the chart's `hour12` style says.
- On a chart too narrow for it, the bar scrolls sideways.
- Its look is the [top bar's](top-bar.md#the-top-bar): 28 px cells in 12 px figures on the chart's ground; the ranges in the muted text, the one in use lit. With the drawing sidebar on, its buttons start right of the sidebar; with the right bar on, it ends left of it.
- Its words go through `setLocale` (see [The language](saving-and-language.md#the-language)): `bottomBar` (its name), `rangeDay`, `rangeMonth` and `rangeYear` (the short units: `D`, `M`, `Y`), `rangeYtd`, `rangeAll`, `rangeYtdName`, `rangeAllName`, `rangeTitle` (`'{range} in {period} bars'`), `goTo`, `goToDate`, `goToTime`, `goToGo` and `goToClock`; the periods' words are the time frame menu's.

## What is fetched

The bar is a chunk of its own (about 5 kB gzipped), fetched only when the chart has `bottomBar`. `chart.ready()` waits for it.
