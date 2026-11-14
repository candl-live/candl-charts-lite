//@version   3
//@name      Stochastic Momentum Index
//@short     SMI
//@placement pane
//@category  Oscillators
//@range     -100 100

// The standard "Stochastic momentum index".
// Close relative to the midpoint of the %K-bar high/low range, double-EMA
// smoothed, over the double-EMA smoothed range:
//   SMI = 200 · ema(ema(close − (hh + ll)/2, d), d) / ema(ema(hh − ll, d), d)
// A smoothed range of 0 divides by zero, which the original leaves as na (a gap).
// Signal = EMA(SMI, EMA length).
const kLen = input.int('kLength', '%K Length', 10, { min: 1, max: 15000 })
const dLen = input.int('dLength', '%D Length', 3, { min: 1, max: 4999 })
const emaLen = input.int('emaLength', 'EMA Length', 3, { min: 1, max: 4999 })

const hh = ta.highest(high, kLen)
const ll = ta.lowest(low, kLen)
const rel = hh.map((h, i) => (h === null || ll[i] === null ? null : close[i] - (h + ll[i]) / 2))
const range = hh.map((h, i) => (h === null || ll[i] === null ? null : h - ll[i]))
const avgRel = ta.ema(ta.ema(rel, dLen), dLen)
const avgRange = ta.ema(ta.ema(range, dLen), dLen)
const smi = avgRel.map((r, i) => {
  const d = avgRange[i]
  return r === null || d === null || d === 0 ? null : (200 * r) / d
})
const signal = ta.ema(smi, emaLen)

plot(smi, { name: 'smi', color: '#2196F3' })
plot(signal, { name: 'signal', color: '#FF9800' })
hline(40, { name: 'Overbought', color: '#787B86' })
hline(-40, { name: 'Oversold', color: '#787B86' })
hline(0, { name: 'Zero', color: 'rgba(120, 123, 134, 0.5)' })
bgfill(40, -40, { color: '#2196F3', opacity: 0.1 })
