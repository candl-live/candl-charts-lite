//@version   3
//@name      Pring's Special K
//@short     Special K
//@placement pane
//@category  Oscillators

// The standard "Pring's special K", which calls
// specialK() from the standard ta library. Martin Pring's Special K is
// a weighted sum of twelve SMA-smoothed rates of change, from short-term
// (ROC 10) to long-term (ROC 530), weights 1-2-3-4 repeated over three cycles.
// The signal line is smoothed twice: SMA(SMA(Special K, length 1), length 2).
// The longest term needs 530 + 195 − 1 bars before the first value.
const src = input.source('source', 'Source', 'close')
const length1 = input.int('length1', 'Signal length 1', 100, { min: 1, max: 500 })
const length2 = input.int('length2', 'Signal length 2', 100, { min: 1, max: 500 })

const table = [
  // [roc length, sma length, weight]
  [10, 10, 1], [15, 10, 2], [20, 10, 3], [30, 15, 4],
  [40, 50, 1], [65, 65, 2], [75, 75, 3], [100, 100, 4],
  [195, 130, 1], [265, 130, 2], [390, 130, 3], [530, 195, 4],
]

const specialK = new Array(bar_count).fill(0)
for (const [r, s, w] of table) {
  const part = ta.sma(ta.roc(src, r), s)
  for (let i = 0; i < bar_count; i++) {
    const v = part[i]
    specialK[i] = v === null || specialK[i] === null ? null : specialK[i] + w * v
  }
}
const signal = ta.sma(ta.sma(specialK, length1), length2)

plot(specialK, { name: 'specialk', color: '#2962FF' })
plot(signal, { name: 'signal', color: '#FF6D00' })
hline(0, { name: 'Zero', color: '#787B86' })
