//@version   3
//@name      Chande Kroll Stop
//@short     CK Stop
//@placement overlay
//@category  Trend

// The standard "Chande Kroll stop".
// Its coefficient x is a whole number there (input.int), so it is here too.
// first high stop = highest(high, p) − x·ATR(p); stop short = highest(that, q).
// first low stop  = lowest(low, p) + x·ATR(p);   stop long  = lowest(that, q).
const p = input.int('p', 'ATR Length (p)', 10, { min: 1, max: 5000 })
const x = input.int('x', 'ATR Coefficient (x)', 1, { min: 1, max: 100 })
const q = input.int('q', 'Stop Length (q)', 9, { min: 1, max: 5000 })

const atr = ta.atr(high, low, close, p)
const hh = ta.highest(high, p)
const ll = ta.lowest(low, p)
const firstHigh = hh.map((h, i) => (h === null || atr[i] === null ? null : h - x * atr[i]))
const firstLow = ll.map((l, i) => (l === null || atr[i] === null ? null : l + x * atr[i]))

plot(ta.lowest(firstLow, q), { name: 'stop long', color: '#2962FF' })
plot(ta.highest(firstHigh, q), { name: 'stop short', color: '#FF6D00' })
