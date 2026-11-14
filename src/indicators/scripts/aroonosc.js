//@version   3
//@name      Aroon Oscillator
//@short     AroonOsc
//@placement pane
//@category  Trend
//@range     -100 100

// The standard "Aroon oscillator", which uses
// aroon() from the standard ta library.
// Aroon Up − Aroon Down. Up = 100·(n − bars since the highest high)/n over the
// last n + 1 bars, and Down is the same for the lowest low. The line and its
// shading to zero are green at or above zero and red below.
const length = input.int('length', 'Length', 14, { min: 1, max: 5000 })

const hb = ta.highestbars(high, length + 1)
const lb = ta.lowestbars(low, length + 1)
const osc = hb.map((b, i) => (b === null || lb[i] === null ? null : (100 * (b + length)) / length - (100 * (lb[i] + length)) / length))
const zero = osc.map((x) => (x === null ? null : 0))
const colors = osc.map((x) => (x === null ? null : x >= 0 ? '#4CAF50' : '#FF5252'))

// One fill per color: a fill takes a single color, so the area above zero and
// the area below it are drawn separately.
fill(osc.map((x) => (x === null ? null : Math.max(x, 0))), zero, { name: 'above', color: '#4CAF50', fillOpacity: 0.1 })
fill(osc.map((x) => (x === null ? null : Math.min(x, 0))), zero, { name: 'below', color: '#FF5252', fillOpacity: 0.1 })
plot(osc, { name: 'osc', color: '#4CAF50', colors })

hline(0, { name: 'Center', color: '#787B86', dash: 'dashed' })
hline(90, { name: 'Upper level', color: '#787B86', dash: 'dashed' })
hline(-90, { name: 'Lower level', color: '#787B86', dash: 'dashed' })
