//@version   3
//@name      Relative Vigor Index
//@short     RVGI
//@placement pane
//@category  Oscillators

// The standard "Relative vigor index".
// RVGI = Σ swma(close − open) / Σ swma(high − low) over n, where swma is the
// symmetric 4-bar 1-2-2-1 weighted average. Signal = swma(RVGI). A zero
// range sum divides by zero, which the original leaves as na.
const length = input.int('length', 'Length', 10, { min: 1, max: 500 })
const offset = input.int('offset', 'Offset', 0, { min: -500, max: 500, legend: false })

const co = new Array(bar_count).fill(null)
const hl = new Array(bar_count).fill(null)
for (let i = 0; i < bar_count; i++) {
  co[i] = close[i] - open[i]
  hl[i] = high[i] - low[i]
}
const num = ta.sum(ta.swma(co), length)
const den = ta.sum(ta.swma(hl), length)
const rvgi = num.map((x, i) => (x === null || den[i] === null || den[i] === 0 ? null : x / den[i]))
const signal = ta.swma(rvgi)

plot(rvgi, { name: 'rvgi', color: '#008000', offset })
plot(signal, { name: 'signal', color: '#FF0000', offset })
