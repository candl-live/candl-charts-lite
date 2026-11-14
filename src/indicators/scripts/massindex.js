//@version   3
//@name      Mass Index
//@short     Mass Index
//@placement pane
//@category  Volatility

// The standard "Mass index".
// Σ over `length` of EMA(high − low, 9) / EMA(EMA(high − low, 9), 9).
const length = input.int('length', 'Length', 10, { min: 1, max: 500 })

const span = high.map((h, i) => h - low[i])
const e1 = ta.ema(span, 9)
const e2 = ta.ema(e1, 9)
const ratio = e1.map((a, i) => (a === null || e2[i] === null || e2[i] === 0 ? null : a / e2[i]))

plot(ta.sum(ratio, length), { name: 'mi', color: '#2962FF' })
