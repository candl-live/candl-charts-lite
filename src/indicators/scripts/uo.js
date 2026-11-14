//@version   3
//@name      Ultimate Oscillator
//@short     UO
//@placement pane
//@category  Oscillators
//@range     0 100

// The standard "Ultimate oscillator", which draws
// the oscillator alone, with no level lines.
// bp = close − min(low, close[1]), tr = max(high, close[1]) − min(low, close[1]),
// avgN = Σbp/Σtr over N; UO = 100 · (4·avgFast + 2·avgMiddle + avgSlow) / 7.
const fast = input.int('fast', 'Fast Length', 7, { min: 1, max: 500 })
const middle = input.int('middle', 'Middle Length', 14, { min: 1, max: 500 })
const slow = input.int('slow', 'Slow Length', 28, { min: 1, max: 500 })

const bp = new Array(bar_count).fill(null)
const tr = new Array(bar_count).fill(null)
for (let i = 1; i < bar_count; i++) {
  const lo = Math.min(low[i], close[i - 1])
  const hi = Math.max(high[i], close[i - 1])
  bp[i] = close[i] - lo
  tr[i] = hi - lo
}
function average(len) {
  const b = ta.sum(bp, len)
  const t = ta.sum(tr, len)
  return b.map((x, i) => (x === null || t[i] === null || t[i] === 0 ? null : x / t[i]))
}
const a1 = average(fast)
const a2 = average(middle)
const a3 = average(slow)
const uo = a1.map((x, i) => (x === null || a2[i] === null || a3[i] === null ? null : (100 * (4 * x + 2 * a2[i] + a3[i])) / 7))

plot(uo, { name: 'uo', color: '#F44336' })
