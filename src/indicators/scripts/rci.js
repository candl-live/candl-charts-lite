//@version   3
//@name      Rank Correlation Index
//@short     RCI
//@placement pane
//@category  Oscillators
//@range     -100 100

// The standard "Rank correlation index".
// Spearman rank correlation between price and time over n bars, × 100:
// RCI = (1 − 6·Σd² / (n·(n² − 1)))·100, where d = time rank − price rank.
// Rising prices read +100. Tied prices share the average rank. A length of 1
// has no ranking to compare (n² − 1 = 0), so it draws nothing.
// Like the original's, it also draws a smoothing MA of the RCI (an SMA 14 by
// default), optionally with Bollinger Bands around it.
const src = input.source('source', 'Source', 'close')
const length = input.int('length', 'RCI Length', 10, { min: 1, max: 500 })
const maType = input.select('maType', 'Smoothing Type', ['None', 'SMA', 'SMA + Bollinger Bands', 'EMA', 'SMMA (RMA)', 'WMA', 'VWMA'], 'SMA', { legend: false })
const maLength = input.int('maLength', 'Smoothing Length', 14, { min: 1, max: 500, legend: false })
const bbMult = input.float('bbMult', 'BB StdDev', 2, { min: 0.001, max: 50, step: 0.5, legend: false })

// Sliding-window ranks in O(n) per bar: for each value in the window keep how
// many others are greater (g) and equal (e); its price rank (highest = 1, ties
// averaged) is 1 + g + e/2, and its time rank (newest = 1) is bars ago + 1.
function rci(src, n) {
  const out = new Array(bar_count).fill(null)
  const vals = new Float64Array(n)
  const g = new Float64Array(n)
  const e = new Float64Array(n)
  const denom = n * (n * n - 1)
  let head = 0 // slot of the oldest value
  let count = 0
  for (let t = 0; t < bar_count; t++) {
    const x = src[t]
    if (na(x)) {
      head = 0
      count = 0
      continue
    }
    if (count === n) {
      const z = vals[head]
      for (let k = 1; k < n; k++) {
        const s = (head + k) % n
        if (z > vals[s]) g[s]--
        else if (z === vals[s]) e[s]--
      }
      head = (head + 1) % n
      count--
    }
    let gx = 0
    let ex = 0
    for (let k = 0; k < count; k++) {
      const s = (head + k) % n
      const y = vals[s]
      if (x > y) g[s]++
      else if (x === y) { e[s]++; ex++ }
      else gx++
    }
    const slot = (head + count) % n
    vals[slot] = x
    g[slot] = gx
    e[slot] = ex
    count++
    if (count === n) {
      let d2 = 0
      for (let k = 0; k < n; k++) {
        const s = (head + k) % n
        const d = n - k - (1 + g[s] + e[s] / 2)
        d2 += d * d
      }
      out[t] = (1 - (6 * d2) / denom) * 100
    }
  }
  return out
}

const value = length < 2 ? new Array(bar_count).fill(null) : rci(src, length)

plot(value, { name: 'rci', color: '#2196F3' })
hline(0, { name: 'Middle Band', color: '#787B86' })
hline(80, { name: 'Upper Band', color: '#787B86' })
hline(-80, { name: 'Lower Band', color: '#787B86' })
bgfill(80, -80, { color: '#2196F3', opacity: 0.1 })

if (maType !== 'None') {
  const isBB = maType === 'SMA + Bollinger Bands'
  const ma = ta.ma(isBB ? 'SMA' : maType, value, maLength, volume)
  plot(ma, { name: 'rci-based ma', color: '#FFEB3B' })
  if (isBB) {
    const dev = ta.stdev(value, maLength)
    const upper = ma.map((m, i) => (m === null || dev[i] === null ? null : m + dev[i] * bbMult))
    const lower = ma.map((m, i) => (m === null || dev[i] === null ? null : m - dev[i] * bbMult))
    plot(upper, { name: 'upper bollinger band', color: '#4CAF50' })
    plot(lower, { name: 'lower bollinger band', color: '#4CAF50' })
    fill(upper, lower, { name: 'bollinger bands fill', color: '#4CAF50', fillOpacity: 0.1 })
  }
}
