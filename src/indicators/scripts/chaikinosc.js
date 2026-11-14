//@version   3
//@name      Chaikin Oscillator
//@short     Chaikin Osc
//@placement pane
//@category  Volume
//@needs     volume

// The standard "Chaikin oscillator".
// EMA(ADL, fast) − EMA(ADL, slow), where ADL is the Accumulation/Distribution line.
const fast = input.int('fast', 'Fast Length', 3, { min: 1, max: 500 })
const slow = input.int('slow', 'Slow Length', 10, { min: 1, max: 500 })

const adl = new Array(bar_count).fill(null)
let total = 0
for (let i = 0; i < bar_count; i++) {
  const range = high[i] - low[i]
  if (range !== 0 && Number.isFinite(range) && Number.isFinite(volume[i])) {
    total += ((2 * close[i] - low[i] - high[i]) / range) * volume[i]
  }
  adl[i] = total
}
const f = ta.ema(adl, fast)
const s = ta.ema(adl, slow)

plot(f.map((x, i) => (x === null || s[i] === null ? null : x - s[i])), { name: 'osc', color: '#EC407A' })
hline(0, { name: 'Zero', color: '#787B86' })
