//@version   4
//@name      Commodity Channel Index
//@short     CCI
//@placement pane
//@category  Oscillators

// The standard "Commodity channel index".
// (src − SMA(src)) / (0.015 × mean deviation). Oscillates around 0; ±100 are
// the conventional bands. A window with no deviation has no value (the original's
// division by zero). As in the original, an SMA(14) of the CCI is drawn by
// default ("Smoothing"), optionally with Bollinger Bands around it.
const period = input.int('period', 'Length', 20, { min: 1 })
const src = input.source('source', 'Source', 'hlc3')
const maType = input.select('maType', 'Smoothing Type', ['None', 'SMA', 'SMA + Bollinger Bands', 'EMA', 'SMMA (RMA)', 'WMA', 'VWMA'], 'SMA', { legend: false })
const maLength = input.int('maLength', 'Smoothing Length', 14, { legend: false })
const bbMult = input.float('bbMult', 'BB StdDev', 2, { min: 0.001, max: 50, step: 0.5, legend: false })

const mean = ta.sma(src, period)
const md = ta.dev(src, period)
const cci = mean.map((m, i) => (m === null || md[i] === null || md[i] === 0 ? null : (src[i] - m) / (0.015 * md[i])))

plot(cci, { name: 'cci', color: '#2962FF' })

hline(100, { name: 'Upper Band', color: '#787B86' })
hline(0, { name: 'Middle Band', color: '#787B8680' })
hline(-100, { name: 'Lower Band', color: '#787B86' })
bgfill(100, -100, { color: '#2196F3', opacity: 0.1 })

if (maType !== 'None') {
  const isBB = maType === 'SMA + Bollinger Bands'
  const smoothing = ta.ma(isBB ? 'SMA' : maType, cci, maLength, volume)
  plot(smoothing, { name: 'cci-based ma', color: '#FFEB3B' })
  if (isBB) {
    const dev = ta.stdev(cci, maLength)
    const upper = smoothing.map((m, i) => (m === null || dev[i] === null ? null : m + dev[i] * bbMult))
    const lower = smoothing.map((m, i) => (m === null || dev[i] === null ? null : m - dev[i] * bbMult))
    plot(upper, { name: 'upper bollinger band', color: '#4CAF50' })
    plot(lower, { name: 'lower bollinger band', color: '#4CAF50' })
    fill(upper, lower, { name: 'bollinger bands fill', color: '#4CAF50', fillOpacity: 0.1 })
  }
}
