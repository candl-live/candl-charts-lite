//@version   3
//@name      Balance of Power
//@short     BOP
//@placement pane
//@category  Oscillators
//@range     -1 1

// The standard "Balance of power":
// (close − open) / (high − low). A bar whose high equals its low divides by
// zero, which the original leaves as na, so it shows as a gap. No level lines.
const values = new Array(bar_count).fill(null)
for (let i = 0; i < bar_count; i++) {
  const range = high[i] - low[i]
  const v = (close[i] - open[i]) / range
  if (range !== 0 && Number.isFinite(v)) values[i] = v
}

plot(values, { name: 'bop', color: '#F23645' })
