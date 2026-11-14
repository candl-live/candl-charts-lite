//@version   3
//@name      Price Volume Trend
//@short     PVT
//@placement pane
//@category  Volume
//@needs     volume

// The standard "Price-volume trend": ta.cum(ta.change(close) / close[1] × volume).
// Running total of volume · (close − close[1]) / close[1]. Starts at 0 on the
// first loaded candle.
const values = new Array(bar_count).fill(null)
let total = 0
for (let i = 0; i < bar_count; i++) {
  if (i > 0 && close[i - 1] !== 0 && Number.isFinite(close[i - 1]) && Number.isFinite(close[i]) && Number.isFinite(volume[i])) {
    total += ((close[i] - close[i - 1]) / close[i - 1]) * volume[i]
  }
  values[i] = total
}

plot(values, { name: 'pvt', color: '#2962FF' })
