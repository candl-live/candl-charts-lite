//@version   3
//@name      Detrended Price Oscillator
//@short     DPO
//@placement pane
//@category  Oscillators

// The standard "Detrended price oscillator".
// barsback = floor(n/2) + 1.
// Not centered: close − SMA(close, n)[barsback].
// Centered: close[barsback] − SMA(close, n), drawn barsback bars to the left.
const period = input.int('period', 'Length', 21, { min: 1, max: 500 })
const centered = input.bool('centered', 'Centered', false)

const barsback = Math.floor(period / 2) + 1
const ma = ta.sma(close, period)
const dpo = new Array(bar_count).fill(null)
for (let i = barsback; i < bar_count; i++) {
  const v = centered
    ? (ma[i] === null ? null : close[i - barsback] - ma[i])
    : (ma[i - barsback] === null ? null : close[i] - ma[i - barsback])
  dpo[i] = v
}

plot(dpo, { name: 'dpo', color: '#43A047', offset: centered ? -barsback : 0 })
hline(0, { name: 'Zero Line', color: '#787B86' })
