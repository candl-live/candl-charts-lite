//@version   1
//@name      Power-Law Model
//@short     Power Law
//@placement overlay
//@category  Trend

// Bitcoin's power-law model: fair price = 10^(a + b · log10(d)), with d the
// days since the genesis block (2009-01-03 00:00 UTC), from each bar's time.
// Defaults (verify): a = −17.016, b = 5.845 (Burger's 2019 log-log fit of
// BTC/USD); support = 0.42 × fair and resistance = 4 × fair, which bracket
// the historical lows and cycle tops. Meaningful for BTC/USD only; the
// coefficients are inputs. A dashed copy of each line projects `projection`
// bars past the last candle (bar spacing = the smallest recent step).
const a = input.float('intercept', 'Intercept a', -17.016, { min: -40, max: 0, step: 0.001 })
const b = input.float('slope', 'Slope b', 5.845, { min: 0, max: 20, step: 0.001 })
const supMult = input.float('supportMult', 'Support × fair', 0.42, { min: 0.01, max: 1, step: 0.01 })
const resMult = input.float('resistanceMult', 'Resistance × fair', 4, { min: 1, max: 100, step: 0.1 })
const projection = input.int('projection', 'Projection bars', 500, { min: 0, max: 500 })

const GENESIS = Date.UTC(2009, 0, 3)
const DAY = 86400000
const model = (ms) => {
  const d = (ms - GENESIS) / DAY
  return d > 0 ? Math.pow(10, a + b * Math.log10(d)) : null
}

const fair = new Array(bar_count).fill(null)
for (let i = 0; i < bar_count; i++) fair[i] = model(time[i])
const scale = (series, m) => series.map((x) => (x === null ? null : x * m))

// Projection: source bar i is drawn at i + K, i.e. at time[last] + (i + K − last) · step.
let step = Infinity
for (let i = Math.max(1, bar_count - 200); i < bar_count; i++) {
  const d = time[i] - time[i - 1]
  if (d > 0 && d < step) step = d
}
const K = Number.isFinite(step) ? projection : 0
const last = bar_count - 1
const ahead = new Array(bar_count).fill(null)
if (K > 0) for (let i = Math.max(0, last - K); i <= last; i++) ahead[i] = model(time[last] + (i + K - last) * step)

const COLORS = { fair: '#2962FF', support: '#089981', resistance: '#F23645' }
fill(scale(fair, resMult), scale(fair, supMult), { name: 'band', color: '#2962FF', fillOpacity: 0.05 })
plot(fair, { name: 'fair', color: COLORS.fair })
plot(scale(fair, supMult), { name: 'support', color: COLORS.support })
plot(scale(fair, resMult), { name: 'resistance', color: COLORS.resistance })
if (K > 0) {
  plot(ahead, { name: 'fair projection', color: COLORS.fair, lineStyle: 'dashed', offset: K })
  plot(scale(ahead, supMult), { name: 'support projection', color: COLORS.support, lineStyle: 'dashed', offset: K })
  plot(scale(ahead, resMult), { name: 'resistance projection', color: COLORS.resistance, lineStyle: 'dashed', offset: K })
}
