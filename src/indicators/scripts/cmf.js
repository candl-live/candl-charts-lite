//@version   3
//@name      Chaikin Money Flow
//@short     CMF
//@placement pane
//@category  Volume
//@needs     volume

// The standard "Chaikin money flow".
// Σ(money-flow volume)/Σ(volume) over n, where a bar's money-flow multiplier is
// (2·close − low − high)/(high − low), or 0 on a flat bar (the original also zeroes a
// bar whose close equals both its high and low, which is the same flat bar).
const length = input.int('length', 'Length', 20, { min: 1, max: 500 })

const mfv = new Array(bar_count).fill(null)
for (let i = 0; i < bar_count; i++) {
  const range = high[i] - low[i]
  mfv[i] = range === 0 ? 0 : (((2 * close[i] - low[i] - high[i]) / range) * volume[i])
}
const num = ta.sum(mfv, length)
const den = ta.sum(volume, length)

plot(num.map((x, i) => (x === null || den[i] === null || den[i] === 0 ? null : x / den[i])), { name: 'cmf', color: '#43A047' })
hline(0, { name: 'Zero', color: '#787B86' })
