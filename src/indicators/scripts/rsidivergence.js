//@version   3
//@name      RSI Divergence Indicator
//@short     RSI Div
//@placement pane
//@category  Oscillators
//@range     0 100

// The standard "RSI divergence indicator".
// Pivots are found on the RSI (left / right lookback; same pivot rule as
// Pivot Points High Low: no older bar beyond it, equal is fine, every newer bar strictly inside; ties
// `verify`). At each RSI pivot low the previous RSI pivot low is the
// reference, if it was confirmed between `rangeLower` and `rangeUpper` bars
// before this one (barssince(plFound[1])):
//   Bull:   price lower low  (low),  RSI higher low
//   H Bull: price higher low,        RSI lower low   (hidden, off by default)
// Pivot highs mirror it with `high` (Bear / H Bear). Each divergence is a line
// between the two RSI pivots and a label at the newer one; the most recent
// 1500 are kept.
const len = input.int('period', 'RSI Period', 14, { min: 1, max: 500 })
const src = input.source('source', 'RSI Source', 'close')
const lbR = input.int('lookbackRight', 'Pivot Lookback Right', 5, { min: 1, max: 100, legend: false })
const lbL = input.int('lookbackLeft', 'Pivot Lookback Left', 5, { min: 1, max: 100, legend: false })
const rangeUpper = input.int('rangeUpper', 'Max of Lookback Range', 60, { min: 1, max: 1000, legend: false })
const rangeLower = input.int('rangeLower', 'Min of Lookback Range', 5, { min: 0, max: 1000, legend: false })
const plotBull = input.bool('plotBull', 'Plot Bullish', true, { legend: false })
const plotHiddenBull = input.bool('plotHiddenBull', 'Plot Hidden Bullish', false, { legend: false })
const plotBear = input.bool('plotBear', 'Plot Bearish', true, { legend: false })
const plotHiddenBear = input.bool('plotHiddenBear', 'Plot Hidden Bearish', false, { legend: false })

const BULL = '#4CAF50'
const BEAR = '#F23645'
const HIDDEN_BULL = 'rgba(76,175,80,0.2)'
const HIDDEN_BEAR = 'rgba(242,54,69,0.2)'

const osc = ta.rsi(src, len)

// Pivot at bar c (stdlib candidate: ta.pivothigh / ta.pivotlow on a series with gaps).
function isPivot(s, c, left, right, isHigh) {
  if (c - left < 0 || c + right >= bar_count) return false
  const x = s[c]
  if (x === null) return false
  for (let j = 1; j <= left; j++) {
    const y = s[c - j]
    if (y === null || (isHigh ? y > x : y < x)) return false
  }
  for (let j = 1; j <= right; j++) {
    const y = s[c + j]
    if (y === null || (isHigh ? y >= x : y <= x)) return false
  }
  return true
}

const MAX_EVENTS = 1500 // most recent divergences kept (line cap 2000)
const events = [] // [previous pivot, pivot, line color, label shape, label color, text]
let prevLow = -1 // confirmation bar of the previous RSI pivot low
let prevHigh = -1
for (let t = lbR; t < bar_count; t++) {
  const c = t - lbR
  if (isPivot(osc, c, lbL, lbR, false)) {
    if (prevLow >= 0) {
      const bars = t - prevLow - 1
      const p = prevLow - lbR
      if (bars >= rangeLower && bars <= rangeUpper) {
        if (plotBull && osc[c] > osc[p] && low[c] < low[p]) {
          events.push([p, c, BULL, 'labelUp', BULL, 'Bull'])
        }
        if (plotHiddenBull && osc[c] < osc[p] && low[c] > low[p]) {
          events.push([p, c, HIDDEN_BULL, 'labelUp', BULL, 'H Bull'])
        }
      }
    }
    prevLow = t
  }
  if (isPivot(osc, c, lbL, lbR, true)) {
    if (prevHigh >= 0) {
      const bars = t - prevHigh - 1
      const p = prevHigh - lbR
      if (bars >= rangeLower && bars <= rangeUpper) {
        if (plotBear && osc[c] < osc[p] && high[c] > high[p]) {
          events.push([p, c, BEAR, 'labelDown', BEAR, 'Bear'])
        }
        if (plotHiddenBear && osc[c] > osc[p] && high[c] < high[p]) {
          events.push([p, c, HIDDEN_BEAR, 'labelDown', BEAR, 'H Bear'])
        }
      }
    }
    prevHigh = t
  }
}

for (const [p, c, lineColor, shape, color, text] of events.slice(-MAX_EVENTS)) {
  line(p, osc[p], c, osc[c], { color: lineColor, width: 2 })
  marker(c, { position: 'price', price: osc[c], shape, color, text, textColor: '#FFFFFF' })
}

plot(osc, { name: 'rsi', color: '#2962FF', lineWidth: 2 })
hline(70, { name: 'Overbought', color: '#787B86', dash: 'dotted' })
hline(50, { name: 'Middle Line', color: '#787B86', dash: 'dotted' })
hline(30, { name: 'Oversold', color: '#787B86', dash: 'dotted' })
bgfill(70, 30, { color: '#2196F3', opacity: 0.1 })
