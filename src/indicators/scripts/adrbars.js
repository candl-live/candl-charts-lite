//@version   2
//@name      Advance/Decline Ratio (Bars)
//@short     ADR (bars)
//@placement pane
//@category  Oscillators

// The standard "Advance-decline ratio (bars)".
// Unlike the market-breadth advance/decline indicators, this one only looks at
// the chart's own candles: over the last n bars it counts up bars (close at or
// above open) and down bars, and plots up ÷ down, or the up count alone when
// there were no down bars. 1 means as many up bars as down bars.
const length = input.int('length', 'Length', 9, { min: 1, max: 500 })

const up = new Array(bar_count).fill(null)
const down = new Array(bar_count).fill(null)
for (let i = 0; i < bar_count; i++) {
  if (na(close[i]) || na(open[i])) continue
  const isUp = close[i] - open[i] >= 0
  up[i] = isUp ? 1 : 0
  down[i] = isUp ? 0 : 1
}
const upBars = ta.sum(up, length)
const downBars = ta.sum(down, length)
// The sliding sums of 0/1 values are whole numbers, so the zero test is exact.
const ratio = upBars.map((u, i) => {
  const d = downBars[i]
  if (u === null || d === null) return null
  return d === 0 ? u : u / d
})

plot(ratio, { name: 'adr_b', color: '#2962FF' })
hline(1, { name: 'Equality Line', color: '#787B86' })
