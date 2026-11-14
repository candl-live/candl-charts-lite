//@version   3
//@name      Ulcer Index
//@short     Ulcer Index
//@placement pane
//@category  Volatility

// The standard "Ulcer index", which uses
// ulcerIndex() from the standard ta library.
// Ulcer Index = sqrt(Σ drawdown² / n) over n bars (the RMS), where drawdown is
// the percent the source sits below its n-bar high: 100 · (src − highest) / highest.
const src = input.source('source', 'Source', 'close')
const length = input.int('length', 'Length', 14, { min: 1, max: 5000 })

const hh = ta.highest(src, length)
const dd2 = hh.map((h, i) => {
  if (h === null || h === 0 || na(src[i])) return null
  const dd = (100 * (src[i] - h)) / h
  return dd * dd
})
// max(0, ·) absorbs the sliding-sum residue that can dip just below 0 after a flat run.
const ulcer = ta.sma(dd2, length).map((x) => (x === null ? null : Math.sqrt(Math.max(0, x))))

fill(ulcer, ulcer.map((x) => (x === null ? null : 0)), { name: 'fill', color: '#2196F3', fillOpacity: 0.1 })
plot(ulcer, { name: 'ulcer', color: '#2962FF' })
hline(0, { name: 'Zero', color: '#787B86', dash: 'dashed' })
