//@version   3
//@name      Choppiness Index
//@short     CHOP
//@placement pane
//@category  Volatility

// The standard "Choppiness index".
// 100·log10(Σ TR over n / (highest high − lowest low)) / log10(n).
// TR on the first bar is high − low (ta.atr(1)). na on a flat window.
const length = input.int('length', 'Length', 14, { min: 1, max: 5000 })
const offset = input.int('offset', 'Offset', 0, { min: -500, max: 500 })

const trSum = ta.sum(ta.tr(high, low, close), length)
const hh = ta.highest(high, length)
const ll = ta.lowest(low, length)
const values = trSum.map((s, i) => {
  if (s === null || hh[i] === null || ll[i] === null) return null
  const v = (100 * Math.log10(s / (hh[i] - ll[i]))) / Math.log10(length)
  return Number.isFinite(v) ? v : null
})

plot(values, { name: 'chop', color: '#2962FF', offset })
hline(61.8, { name: 'Upper Band', color: '#787B86', dash: 'dashed' })
hline(50, { name: 'Middle Band', color: '#787B8680', dash: 'dashed' })
hline(38.2, { name: 'Lower Band', color: '#787B86', dash: 'dashed' })
bgfill(61.8, 38.2, { color: '#2196F3', opacity: 0.1 })
