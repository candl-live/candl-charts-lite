//@version   4
//@name      Simple Moving Average
//@short     SMA
//@placement overlay
//@category  Moving averages

// The standard "Simple moving average".
// The SMA of the source over Length bars, plus the original's optional
// "Smoothing" block: a second moving average of the SMA itself (off by
// default), optionally with Bollinger Bands around it.
const period = input.int('period', 'Length', 9, { min: 1, max: 500 })
const src = input.source('source', 'Source', 'close')
const offset = input.int('offset', 'Offset', 0, { min: -500, max: 500, legend: false })
const maType = input.select('maType', 'Smoothing Type', ['None', 'SMA', 'SMA + Bollinger Bands', 'EMA', 'SMMA (RMA)', 'WMA', 'VWMA'], 'None', { legend: false })
const maLength = input.int('maLength', 'Smoothing Length', 14, { min: 1, max: 500, legend: false })
const bbMult = input.float('bbMult', 'BB StdDev', 2, { min: 0.001, max: 50, step: 0.5, legend: false })

const out = ta.sma(src, period)
plot(out, { name: 'sma', color: '#EF6C00', offset })

// The smoothing lines take no offset in the original either.
if (maType !== 'None') {
  const isBB = maType === 'SMA + Bollinger Bands'
  // "SMA + Bollinger Bands" smooths with an SMA too; VWMA weights by the bar's volume.
  const smoothing = ta.ma(isBB ? 'SMA' : maType, out, maLength, volume)
  plot(smoothing, { name: 'smoothing', color: '#FFEB3B' })
  if (isBB) {
    const dev = ta.stdev(out, maLength)
    const upper = smoothing.map((m, i) => (m === null || dev[i] === null ? null : m + dev[i] * bbMult))
    const lower = smoothing.map((m, i) => (m === null || dev[i] === null ? null : m - dev[i] * bbMult))
    plot(upper, { name: 'bb upper', color: '#4CAF50' })
    plot(lower, { name: 'bb lower', color: '#4CAF50' })
    fill(upper, lower, { name: 'bb fill', color: '#4CAF50', fillOpacity: 0.1 })
  }
}
