# Styles

[← All docs](README.md)

`chart.setStyles(styles)` changes how the chart looks; pass any part of the object below, and what you leave out stays as it is. `chart.getStyles()` returns all of it, and `init('chart', { styles })` sets it from the start. A colour of `null` means the theme's own.

```ts
chart.setStyles({
  grid: {
    show: true,
    horizontal: { show: true, color: '#EDEDED', style: 'dashed' },
    vertical: { show: false },
  },
  candle: {
    type: 'candles',
    bar: {
      compareRule: 'current_open',      // or 'previous_close'
      upColor: '#2DC08E', downColor: '#F92855',
      upBorderColor: null, downBorderColor: null,   // null: the body's colour
      upWickColor: '#2DC08E', downWickColor: '#F92855',
      showBody: true, showBorder: true, showWick: true,
      thin: false,                      // 1 px OHLC bars
    },
    area: {                             // Line, Area and Step charts
      lineSize: 2, lineColor: '#1677FF',
      backgroundColor: [{ offset: 0, color: 'rgba(22, 119, 255, 0.02)' }, { offset: 1, color: 'rgba(22, 119, 255, 0.3)' }],
    },
    tooltip: {                          // the legend at the top left
      showRule: 'always',               // or 'none'
      title: { show: true },            // name (or ticker) · period · exchange
      values: { show: true },           // O H L C
      change: { show: true },
      volume: { show: true },
    },
    priceMark: {
      show: true,                       // false hides every mark below
      high: { show: true }, low: { show: true }, highLowLines: false,
      last: {
        show: true,
        line: { show: true, style: 'dashed', size: 1, color: null },
        text: { show: true },
        countdown: false,               // time left in the current bar
      },
    },
  },
  indicator: { lastValueMark: { show: true } },
  xAxis: { tickText: { color: '#76808F', size: 12 }, axisLine: { color: '#888888' } },
  yAxis: { tickText: { color: '#76808F', size: 12 }, axisLine: { color: '#888888' } },
  separator: { color: '#888888' },
  crosshair: {
    show: true,
    horizontal: { line: { style: 'dashed', size: 1, color: '#888888' } },
    vertical: { line: { style: 'dashed', size: 1, color: '#888888' } },
  },
  background: { color: '#ffffff', gradientTo: null },   // gradientTo: a top-to-bottom gradient
  watermark: { show: false, text: '', symbol: true, period: true, color: null, opacity: 0.06, size: 'large', position: 'center' },
  margins: { top: 7, bottom: 7, right: 4 },             // top/bottom: percent of the height (0-25); right: bars (0-100)
  sessionBreaks: { show: true, color: null, size: 1, style: 'dotted' },  // a line where each session begins
  timezone: 'Etc/UTC',                                   // or 'local', or e.g. 'Europe/London'
  dateFormat: 'dd MMM \'yy',
  hour12: false,
})
```

- `candle.type` is one of `candles`, `hollow`, `volcandles`, `heikin`, `bars`, `hlcbars`, `highlow`, `line`, `linemarkers`, `step`, `area`, `hlcarea`, `baseline`, `columns`, `renko`, `kagi`, `linebreak`, `pnf` or `range` (`candle_solid`, `candle_stroke` and `ohlc` work too). On `renko`, `kagi`, `linebreak`, `pnf` and `range`, which are built from price moves rather than time, indicators are switched off.
- `dateFormat` is one of `QQ 'yy`, `QQ yyyy`, `dd MMM 'yy`, `MMM 'yy`, `MMM dd, yyyy`, `MMM yyyy`, `MMM dd`, `dd MMM`, `yyyy-MM-dd`, `yy-MM-dd`, `yy/MM/dd`, `yyyy/MM/dd`, `dd-MM-yyyy`, `dd-MM-yy`, `dd/MM/yy`, `dd/MM/yyyy`, `MM/dd/yy` or `MM/dd/yyyy`.
- Line styles are `solid`, `dashed` or `dotted`. The crosshair's horizontal and vertical lines share one style; so do the two axes' text and lines.
- `sessionBreaks.size` is 1 to 4 px; its colour can have an opacity (`rgba()`). See [Session breaks](#session-breaks).
- A value that can't be used (a colour that isn't one, a size out of range) keeps the current value, with a console warning. A style the chart doesn't have yet (tooltip positions, fonts, paddings, dash patterns, drawing-tool styles) is named in a console warning and the rest still applies.

### Light and dark defaults

A chart starts with the light or dark defaults, by its theme (`init('chart', { theme: 'dark' })` or `chart.setTheme('dark')`). A colour you leave as `null` follows the theme when it changes; a colour you set stays. `getDefaultStyles('light')` and `getDefaultStyles('dark')` (imported from the package) return each set with its colours written out, to start your own from:

```ts
import { getDefaultStyles } from 'candl-charts-lite'

const mine = getDefaultStyles('dark')
mine.candle.bar.upColor = '#26a69a'
mine.background.color = '#101418'
chart.setStyles(mine)
```

Colours can be written as hex (`#rgb`, `#rrggbb`, `#rrggbbaa`), `rgb()`, `rgba()`, `hsl()`, `hsla()` or a CSS colour name.

| Style | Light | Dark |
|---|---|---|
| `grid.show` | `true` | same |
| `grid.horizontal.show` | `true` | same |
| `grid.horizontal.color` | `"rgba(90, 100, 160, 0.08)"` | `"rgba(255, 255, 255, 0.14)"` |
| `grid.horizontal.style` | `"dotted"` | same |
| `grid.vertical.show` | `true` | same |
| `grid.vertical.color` | `"rgba(90, 100, 160, 0.08)"` | `"rgba(255, 255, 255, 0.14)"` |
| `grid.vertical.style` | `"dotted"` | same |
| `candle.type` | `"candles"` | same |
| `candle.bar.compareRule` | `"current_open"` | same |
| `candle.bar.upColor` | `"#089981"` | same |
| `candle.bar.downColor` | `"#F23645"` | same |
| `candle.bar.upBorderColor` | `"#089981"` | same |
| `candle.bar.downBorderColor` | `"#F23645"` | same |
| `candle.bar.upWickColor` | `"#089981"` | same |
| `candle.bar.downWickColor` | `"#F23645"` | same |
| `candle.bar.showBody` | `true` | same |
| `candle.bar.showBorder` | `true` | same |
| `candle.bar.showWick` | `true` | same |
| `candle.bar.thin` | `true` | same |
| `candle.area.lineSize` | `2` | same |
| `candle.area.lineColor` | `"#7C3AED"` | same |
| `candle.area.backgroundColor` | `[{"offset":0,"color":"rgba(124, 58, 237, 0.02)"},{"offset":1,"color":"rgba(124, 58, 237, 0.38)"}]` | same |
| `candle.priceMark.show` | `true` | same |
| `candle.priceMark.high.show` | `false` | same |
| `candle.priceMark.low.show` | `false` | same |
| `candle.priceMark.highLowLines` | `false` | same |
| `candle.priceMark.last.show` | `true` | same |
| `candle.priceMark.last.line.show` | `true` | same |
| `candle.priceMark.last.line.style` | `"dotted"` | same |
| `candle.priceMark.last.line.size` | `1` | same |
| `candle.priceMark.last.line.color` | `null` | same |
| `candle.priceMark.last.text.show` | `true` | same |
| `candle.priceMark.last.countdown` | `false` | same |
| `indicator.lastValueMark.show` | `true` | same |
| `xAxis.tickText.color` | `"#0F0F0F"` | `"#D2D5E0"` |
| `xAxis.tickText.size` | `11` | same |
| `xAxis.axisLine.color` | `"rgba(74, 84, 140, 0.3)"` | `"rgba(255, 255, 255, 0.16)"` |
| `yAxis.tickText.color` | `"#0F0F0F"` | `"#D2D5E0"` |
| `yAxis.tickText.size` | `11` | same |
| `yAxis.axisLine.color` | `"rgba(74, 84, 140, 0.3)"` | `"rgba(255, 255, 255, 0.16)"` |
| `separator.color` | `"rgba(74, 84, 140, 0.3)"` | `"rgba(255, 255, 255, 0.16)"` |
| `crosshair.show` | `true` | same |
| `crosshair.horizontal.line.style` | `"dashed"` | same |
| `crosshair.horizontal.line.size` | `1` | same |
| `crosshair.horizontal.line.color` | `"rgba(105, 109, 120, 0.9)"` | `"rgba(149, 152, 161, 0.9)"` |
| `crosshair.vertical.line.style` | `"dashed"` | same |
| `crosshair.vertical.line.size` | `1` | same |
| `crosshair.vertical.line.color` | `"rgba(105, 109, 120, 0.9)"` | `"rgba(149, 152, 161, 0.9)"` |
| `background.color` | `"#FFFFFF"` | `"#0F0F0F"` |
| `background.gradientTo` | `null` | same |
| `watermark.show` | `false` | same |
| `watermark.text` | `""` | same |
| `watermark.symbol` | `true` | same |
| `watermark.period` | `true` | same |
| `watermark.color` | `"#0F0F0F"` | `"#FAFBFF"` |
| `watermark.opacity` | `0.12` | same |
| `watermark.size` | `"medium"` | same |
| `watermark.position` | `"center"` | same |
| `margins.top` | `7` | same |
| `margins.bottom` | `7` | same |
| `margins.right` | `4` | same |
| `sessionBreaks.show` | `true` | same |
| `sessionBreaks.color` | `"rgba(74, 84, 140, 0.3)"` | `"rgba(255, 255, 255, 0.16)"` |
| `sessionBreaks.size` | `1` | same |
| `sessionBreaks.style` | `"dotted"` | same |
| `timezone` | `"Etc/UTC"` | same |
| `dateFormat` | `"dd MMM 'yy"` | same |
| `hour12` | `false` | same |

`hour12` writes every time on the chart (the time axis, the crosshair's time, the legend and the bottom bar's clock) in 12 hours (`2:30 PM`) instead of 24 (`14:30`). In a workspace it is one setting: set on any chart, every chart takes it.

`candle.priceMark.last.line.color` is `null` in both: the last price's line takes the last bar's colour.

`sessionBreaks.color` is `null` in both until set: the breaks take the scales' line colour (`yAxis.axisLine.color`), which `getDefaultStyles` writes out.

## Session breaks

A vertical line where each session (trading day) begins, on charts of bars shorter than a day; Chart settings' Events tab sets them too.

```ts
chart.setStyles({ sessionBreaks: { show: true, color: 'rgba(124, 58, 237, 0.6)', size: 2, style: 'dashed' } })
```

Where a session begins:

- **The market's own day**, when its symbol says where it trades: `timezone`, its exchange's IANA zone (`'Asia/Kolkata'`, `'America/New_York'`), and optionally `session`, its regular hours there (`'0915-1530'`, or `'09:15-15:30'`). A session opening at 17:00 (`'1700-1700'`) has its breaks at 17:00 there. The symbol search copies both from an adapter's market when the adapter gives them (see [Adapters](adapters.md#sessions-and-time-zones)); `setSymbol` takes them too.
- **Otherwise, a day in the chart's own time zone** (`styles.timezone`, UTC by default): midnight on the chart's clock. A zone the browser doesn't know counts as none, and `session` is read only with a `timezone`.

candl.live draws them on its exchange's clock, which is UTC for markets it has no zone for; with the default time zone (UTC) the package's breaks fall at the same places.

