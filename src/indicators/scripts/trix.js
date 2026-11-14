//@version   1
//@name      TRIX
//@short     TRIX
//@placement pane
//@category  Oscillators

// TRIX = 10000 · change(ema(ema(ema(ln(close), n), n), n)): the one-bar change
// of a triple-smoothed log price, in basis points.
const length = input.int('length', 'Length', 18, { min: 1, max: 500 })

const logClose = new Array(bar_count).fill(null)
for (let i = 0; i < bar_count; i++) logClose[i] = close[i] > 0 ? Math.log(close[i]) : null
const triple = ta.ema(ta.ema(ta.ema(logClose, length), length), length)
const trix = ta.change(triple, 1).map((x) => (x === null ? null : 10000 * x))

plot(trix, { name: 'trix', color: '#F44336' })
hline(0, { name: 'Zero', color: '#787B86', dash: 'dashed' })
