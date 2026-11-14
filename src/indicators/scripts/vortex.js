//@version   3
//@name      Vortex Indicator
//@short     VI
//@placement pane
//@category  Trend

// VI+ = Σ|high − low[1]| / Σ true range and VI− = Σ|low − high[1]| / Σ true
// range, both summed over the last n bars.
// The standard "Vortex indicator".
const length = input.int('length', 'Length', 14, { min: 2, max: 500 })

const vmPlus = new Array(bar_count).fill(null)
const vmMinus = new Array(bar_count).fill(null)
for (let i = 1; i < bar_count; i++) {
  vmPlus[i] = Math.abs(high[i] - low[i - 1])
  vmMinus[i] = Math.abs(low[i] - high[i - 1])
}
const sumPlus = ta.sum(vmPlus, length)
const sumMinus = ta.sum(vmMinus, length)
const sumTr = ta.sum(ta.tr(high, low, close), length)

const ratio = (num) => num.map((x, i) => (x === null || sumTr[i] === null || sumTr[i] === 0 ? null : x / sumTr[i]))
plot(ratio(sumPlus), { name: 'plus', color: '#2962FF' })
plot(ratio(sumMinus), { name: 'minus', color: '#E91E63' })
