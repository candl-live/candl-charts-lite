//@version   3
//@name      24-hour Volume
//@short     24h Vol
//@placement pane
//@category  Volume
//@needs     volume

// The standard "24-hour volume", except where it
// needs data candles don't have. The original sums the last 24 hours of a lower
// timeframe (1-minute bars on intraday charts, 5-minute on daily, 60-minute
// above) and can convert to another currency. Here the window is made of the
// chart's own bars: the same sum wherever the bar size divides a day (intraday
// and daily charts), but on weekly and longer bars it covers the whole bar
// rather than its last 24 hours. Currency conversion isn't available.
// Rolling sum of volume over the bars that opened in the last 24 hours
// (time > t − 24h, current bar included). 'Quote' (the original's default
// currency volume) multiplies each bar's volume by the price source first;
// 'Base' sums raw volume. Before 24h of history exists the sum covers what
// is loaded. The latest value is also shown as a label on the last bar.
const unit = input.select('unit', 'Volume', ['Quote', 'Base'], 'Quote')
const src = input.source('source', 'Price Source', 'close')

const DAY = 86400000
const values = new Array(bar_count).fill(null)
let sum = 0
let j = 0
for (let i = 0; i < bar_count; i++) {
  const v = Number.isFinite(volume[i]) ? (unit === 'Quote' ? volume[i] * src[i] : volume[i]) : 0
  sum += Number.isFinite(v) ? v : 0
  while (time[j] <= time[i] - DAY) {
    const old = Number.isFinite(volume[j]) ? (unit === 'Quote' ? volume[j] * src[j] : volume[j]) : 0
    sum -= Number.isFinite(old) ? old : 0
    j++
  }
  values[i] = sum
}

const compact = (x) => {
  const units = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]
  for (const [size, suffix] of units) if (Math.abs(x) >= size) return (x / size).toFixed(2) + suffix
  return x.toFixed(2)
}

histogram(values, { name: '24h volume', color: '#2962FF' })
if (bar_count > 0 && values[bar_count - 1] !== null) {
  label(bar_count - 1, values[bar_count - 1], compact(values[bar_count - 1]), { color: '#2962FF', textColor: '#ffffff', anchor: 'above' })
}
