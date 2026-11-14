//@version   3
//@name      Trend Strength Index
//@short     TSI
//@placement pane
//@category  Trend
//@range     -1 1

// The standard "Trend strength index".
// Pearson correlation of close against the bar index over n bars:
// +1 is a perfectly straight uptrend, −1 a straight downtrend.
// The original's color inputs and gradient fills aren't available here; the
// band lines keep its default colors.
const length = input.int('length', 'Length', 14, { min: 2, max: 500 })

const index = new Array(bar_count)
for (let i = 0; i < bar_count; i++) index[i] = i

plot(ta.correlation(close, index, length), { name: 'strength', color: '#7E57C2' })
hline(0, { name: 'Middle Band', color: 'rgba(120, 123, 134, 0.5)' })
hline(1, { name: 'Bullish Band', color: '#089981' })
hline(-1, { name: 'Bearish Band', color: '#F23645' })
