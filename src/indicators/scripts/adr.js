//@version   2
//@name      Average Daily Range
//@short     ADR
//@placement pane
//@category  Volatility

// The standard "Average daily range":
// the SMA of each bar's high − low over n bars. Despite the name it averages
// the chart's own bars, so on a daily chart it is the average daily range and
// on an hourly chart the average hourly range.
const length = input.int('length', 'Length', 14, { min: 1, max: 500 })

const range = new Array(bar_count).fill(null)
for (let i = 0; i < bar_count; i++) {
  const r = high[i] - low[i]
  if (Number.isFinite(r)) range[i] = r
}

plot(ta.sma(range, length), { name: 'adr', color: '#2962FF' })
