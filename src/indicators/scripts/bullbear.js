//@version   1
//@name      Bull Bear Power
//@short     BBPower
//@placement pane
//@category  Oscillators

// Bull power (high − EMA) plus bear power (low − EMA), EMA of close.
const length = input.int('length', 'Length', 13, { min: 1, max: 500 })

const e = ta.ema(close, length)
const values = e.map((m, i) => (m === null || na(high[i]) || na(low[i]) ? null : high[i] - m + (low[i] - m)))

histogram(values, { name: 'bbpower', color: '#2962FF', upColor: '#089981', downColor: '#F23645', signed: true })
hline(0, { name: 'Zero Line', color: '#787B86' })
