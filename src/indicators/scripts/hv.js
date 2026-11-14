//@version   3
//@name      Historical Volatility
//@short     HV
//@placement pane
//@category  Volatility

// The standard "Historical volatility".
// 100 · stdev(ln(close/close[1]), n) · sqrt(365 / per), where per is 1 on
// intraday and 1D charts and 7 on anything longer (2D, weekly, …), as in
// The original's source. The chart interval is the median bar-to-bar step.
const length = input.int('length', 'Length', 10, { min: 1, max: 500 })

const steps = []
for (let i = 1; i < bar_count; i++) {
  const d = time[i] - time[i - 1]
  if (d > 0) steps.push(d)
}
steps.sort((a, b) => a - b)
const step = steps.length ? steps[Math.floor(steps.length / 2)] : 0
const DAY = 86400000
const per = step <= DAY * 1.01 ? 1 : 7
const annual = 365

const logret = new Array(bar_count).fill(null)
for (let i = 1; i < bar_count; i++) {
  if (close[i] > 0 && close[i - 1] > 0) logret[i] = Math.log(close[i] / close[i - 1])
}
const sd = ta.stdev(logret, length)
const scale = 100 * Math.sqrt(annual / per)
plot(sd.map((x) => (x === null ? null : x * scale)), { name: 'hv', color: '#2962FF' })
