//@version   3
//@name      Moving Average Ribbon
//@short     MA Ribbon
//@placement overlay
//@category  Moving averages

// The standard "Moving average ribbon".
// Four moving averages, each with its own on/off switch, type, source and
// length. As in the original, the legend shows each MA's type and length only.
const defs = [
  ['ma1', 20, '#F6C309'],
  ['ma2', 50, '#FB9800'],
  ['ma3', 100, '#FB6500'],
  ['ma4', 200, '#F60C0C'],
]
const n = ['1', '2', '3', '4']
for (let k = 0; k < defs.length; k++) {
  const [key, len, color] = defs[k]
  const show = input.bool(key + 'Show', 'MA #' + n[k], true, { legend: false })
  const type = input.ma(key + 'Type', 'MA #' + n[k] + ' type', 'SMA')
  const src = input.source(key + 'Source', 'MA #' + n[k] + ' source', 'close')
  const length = input.int(key + 'Length', 'MA #' + n[k] + ' length', len, { min: 1, max: 500 })
  // A switched-off MA still has its (empty) plot, like the original's display.none,
  // so the outputs stay the same four whatever is shown.
  plot(show ? ta.ma(type, src, length, volume) : new Array(bar_count).fill(null), { name: key, color })
}
