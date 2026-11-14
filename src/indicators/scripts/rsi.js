//@version   4
//@name      Relative Strength Index
//@short     RSI
//@placement pane
//@category  Oscillators
//@range     0 100

// The standard "Relative strength index".
// Wilder's RSI: source-to-source gains and losses, each smoothed with RMA
// (seeded with the SMA of the first `period` changes), then
// RSI = 100 − 100 / (1 + up / down). A window with no losses reads 100, one
// with no gains reads 0. As in the original, an SMA(14) of the RSI is drawn by
// default ("Smoothing"), optionally with Bollinger Bands around it, and regular
// divergences can be marked.
const period = input.int('period', 'RSI Length', 14, { min: 1 })
const src = input.source('source', 'Source', 'close')
const calculateDivergence = input.bool('calculateDivergence', 'Calculate Divergence', false, { legend: false })
const maType = input.select('maType', 'Smoothing Type', ['None', 'SMA', 'SMA + Bollinger Bands', 'EMA', 'SMMA (RMA)', 'WMA', 'VWMA'], 'SMA', { legend: false })
const maLength = input.int('maLength', 'Smoothing Length', 14, { min: 1, legend: false })
const bbMult = input.float('bbMult', 'BB StdDev', 2, { min: 0.001, max: 50, step: 0.5, legend: false })

const change = ta.change(src)
const up = ta.rma(change.map((c) => (c === null ? null : Math.max(c, 0))), period)
const down = ta.rma(change.map((c) => (c === null ? null : -Math.min(c, 0))), period)
const rsi = up.map((u, i) => {
  const d = down[i]
  if (u === null || d === null) return null
  return d === 0 ? 100 : u === 0 ? 0 : 100 - (100 / (1 + u / d))
})

plot(rsi, { name: 'rsi', color: '#7E57C2' })
hline(70, { name: 'Upper Band', color: '#787B86' })
hline(50, { name: 'Middle Band', color: '#787B8680' })
hline(30, { name: 'Lower Band', color: '#787B86' })
bgfill(70, 30, { color: '#7E57C2', opacity: 0.1 })

// The original shades the RSI above 70 green and below 30 red with a gradient;
// this runtime has no gradient fills, so it is a flat tint over the same area.
const overbought = rsi.map((v) => (v !== null && v > 70 ? v : null))
const oversold = rsi.map((v) => (v !== null && v < 30 ? v : null))
fill(overbought, rsi.map((v) => (v !== null && v > 70 ? 70 : null)), { name: 'overbought fill', color: '#4CAF50', fillOpacity: 0.25 })
fill(oversold, rsi.map((v) => (v !== null && v < 30 ? 30 : null)), { name: 'oversold fill', color: '#F23645', fillOpacity: 0.25 })

// Smoothing: a moving average of the RSI, plus ± k standard deviations in
// "SMA + Bollinger Bands" mode.
if (maType !== 'None') {
  const isBB = maType === 'SMA + Bollinger Bands'
  const smoothing = ta.ma(isBB ? 'SMA' : maType, rsi, maLength, volume)
  plot(smoothing, { name: 'rsi-based ma', color: '#FFEB3B' })
  if (isBB) {
    const dev = ta.stdev(rsi, maLength)
    const upper = smoothing.map((m, i) => (m === null || dev[i] === null ? null : m + dev[i] * bbMult))
    const lower = smoothing.map((m, i) => (m === null || dev[i] === null ? null : m - dev[i] * bbMult))
    plot(upper, { name: 'upper bollinger band', color: '#4CAF50' })
    plot(lower, { name: 'lower bollinger band', color: '#4CAF50' })
    fill(upper, lower, { name: 'bollinger bands fill', color: '#4CAF50', fillOpacity: 0.1 })
  }
}

// Divergence (off by default), as the original's RSI: pivots on the RSI with 5
// bars each side; at each pivot low the previous pivot low is the original
// if it was confirmed 5–60 bars earlier (barssince(plFound[1])). Bull: RSI
// higher low with a price lower low; Bear mirrors it on pivot highs.
if (calculateDivergence) {
  const lookbackRight = 5
  const lookbackLeft = 5
  const rangeUpper = 60
  const rangeLower = 5
  const BULL = '#4CAF50'
  const BEAR = '#F23645'

  // Pivot at bar c: no older bar beyond it (equal is fine), every newer bar strictly inside.
  const isPivot = (c, isHigh) => {
    if (c - lookbackLeft < 0 || c + lookbackRight >= bar_count) return false
    const x = rsi[c]
    if (x === null) return false
    for (let j = 1; j <= lookbackLeft; j++) {
      const y = rsi[c - j]
      if (y === null || (isHigh ? y > x : y < x)) return false
    }
    for (let j = 1; j <= lookbackRight; j++) {
      const y = rsi[c + j]
      if (y === null || (isHigh ? y >= x : y <= x)) return false
    }
    return true
  }

  const MAX_EVENTS = 1500 // most recent divergences kept (line cap 2000)
  const events = [] // [previous pivot, pivot, color, label shape, text]
  let prevLow = -1 // confirmation bar of the previous RSI pivot low
  let prevHigh = -1
  for (let t = lookbackRight; t < bar_count; t++) {
    const c = t - lookbackRight
    if (isPivot(c, false)) {
      if (prevLow >= 0) {
        const bars = t - prevLow - 1
        const p = prevLow - lookbackRight
        if (bars >= rangeLower && bars <= rangeUpper && rsi[c] > rsi[p] && low[c] < low[p]) {
          events.push([p, c, BULL, 'labelUp', 'Bull'])
        }
      }
      prevLow = t
    }
    if (isPivot(c, true)) {
      if (prevHigh >= 0) {
        const bars = t - prevHigh - 1
        const p = prevHigh - lookbackRight
        if (bars >= rangeLower && bars <= rangeUpper && rsi[c] < rsi[p] && high[c] > high[p]) {
          events.push([p, c, BEAR, 'labelDown', 'Bear'])
        }
      }
      prevHigh = t
    }
  }
  for (const [p, c, color, shape, text] of events.slice(-MAX_EVENTS)) {
    line(p, rsi[p], c, rsi[c], { color, width: 2 })
    marker(c, { position: 'price', price: rsi[c], shape, color, text, textColor: '#FFFFFF' })
  }
}
