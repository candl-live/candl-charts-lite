//@version   3
//@name      Relative Volatility Index
//@short     RVI
//@placement pane
//@category  Volatility
//@range     0 100

// The standard "Relative volatility index".
// RSI-style ratio of volatility: stdev(close, length) is credited to "up" on a
// rising close and to "down" otherwise, each smoothed with EMA(14):
// RVI = 100 · up / (up + down). The split is the original's expression taken
// literally: a bar whose close fell or held contributes 0 to "up" even before
// the stdev exists, and on the first bar (no change yet) both tests fail, so
// both sides get the stdev. The original's EMA skips na inputs and seeds on its first
// 14 values, the early zeros included, and so does ta.ema here.
// Like the original, it also draws an RVI-based moving average (SMA 14 by
// default; "None" hides it), optionally with Bollinger Bands around it.
const length = input.int('length', 'Length', 10, { min: 1, max: 5000 })
const offset = input.int('offset', 'Offset', 0, { min: -500, max: 500 })
const maType = input.select('maType', 'Type', ['None', 'SMA', 'SMA + Bollinger Bands', 'EMA', 'SMMA (RMA)', 'WMA', 'VWMA'], 'SMA', { legend: false })
const maLength = input.int('maLength', 'Length', 14, { min: 1, max: 5000, legend: false })
const bbMult = input.float('bbMult', 'BB StdDev', 2, { min: 0.001, max: 50, step: 0.5, legend: false })
const smoothing = 14

const sd = ta.stdev(close, length)
const ch = ta.change(close, 1)
const upIn = new Array(bar_count).fill(null)
const dnIn = new Array(bar_count).fill(null)
for (let i = 0; i < bar_count; i++) {
  upIn[i] = ch[i] !== null && ch[i] <= 0 ? 0 : sd[i]
  dnIn[i] = ch[i] !== null && ch[i] > 0 ? 0 : sd[i]
}
const up = ta.ema(upIn, smoothing)
const dn = ta.ema(dnIn, smoothing)
const rvi = up.map((u, i) => (u === null || dn[i] === null || u + dn[i] === 0 ? null : (100 * u) / (u + dn[i])))

hline(80, { name: 'Upper Band', color: '#787B86', dash: 'dashed' })
hline(50, { name: 'Middle Band', color: '#787B8680', dash: 'dashed' })
hline(20, { name: 'Lower Band', color: '#787B86', dash: 'dashed' })
bgfill(80, 20, { color: '#7E57C2', opacity: 0.1 })

plot(rvi, { name: 'rvi', color: '#7E57C2', offset })

if (maType !== 'None') {
  const isBB = maType === 'SMA + Bollinger Bands'
  const ma = ta.ma(isBB ? 'SMA' : maType, rvi, maLength, volume)
  plot(ma, { name: 'RVI-based MA', color: '#FFEB3B' })
  if (isBB) {
    const sdev = ta.stdev(rvi, maLength)
    const band = (sign) => ma.map((m, i) => (m === null || sdev[i] === null ? null : m + sign * sdev[i] * bbMult))
    const upper = band(1)
    const lower = band(-1)
    plot(upper, { name: 'Upper Bollinger Band', color: '#4CAF50' })
    plot(lower, { name: 'Lower Bollinger Band', color: '#4CAF50' })
    fill(upper, lower, { name: 'Bollinger Bands Background Fill', color: '#4CAF50', fillOpacity: 0.1 })
  }
}
