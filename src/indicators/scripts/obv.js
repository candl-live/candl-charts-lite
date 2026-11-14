//@version   4
//@name      On-Balance Volume
//@short     OBV
//@placement pane
//@category  Volume
//@needs     volume

// The standard "On-balance volume".
//   obv = ta.cum(math.sign(ta.change(close)) × volume)
// Running volume: added when the close rises, subtracted when it falls, held
// on an equal close. The first bar has no change, so it adds nothing: the line
// starts at 0 on the first loaded candle and only its shape matters.
// The optional smoothing (off by default, as in the original) is an MA of the
// OBV line, with Bollinger Bands around an SMA in "SMA + Bollinger Bands" mode.
const maType = input.select('maType', 'Type', ['None', 'SMA', 'SMA + Bollinger Bands', 'EMA', 'SMMA (RMA)', 'WMA', 'VWMA'], 'None', { legend: false })
const maLength = input.int('maLength', 'Length', 14, { min: 1, max: 5000, legend: false })
const bbMult = input.float('bbMult', 'BB StdDev', 2, { min: 0.001, max: 50, step: 0.5, legend: false })

const values = new Array(bar_count).fill(null)
let total = 0
for (let i = 0; i < bar_count; i++) {
  if (i > 0 && Number.isFinite(volume[i])) total += Math.sign(close[i] - close[i - 1]) * volume[i]
  values[i] = total
}

plot(values, { name: 'obv', color: '#2962FF' })

if (maType !== 'None') {
  const isBB = maType === 'SMA + Bollinger Bands'
  const ma = ta.ma(isBB ? 'SMA' : maType, values, maLength, volume)
  plot(ma, { name: 'smoothing ma', color: '#FFEB3B' })
  if (isBB) {
    const dev = ta.stdev(values, maLength)
    const upper = ma.map((m, i) => (m === null || dev[i] === null ? null : m + dev[i] * bbMult))
    const lower = ma.map((m, i) => (m === null || dev[i] === null ? null : m - dev[i] * bbMult))
    plot(upper, { name: 'upper bollinger band', color: '#4CAF50' })
    plot(lower, { name: 'lower bollinger band', color: '#4CAF50' })
    fill(upper, lower, { name: 'bollinger bands fill', color: '#4CAF50', fillOpacity: 0.1 })
  }
}
