//@version   3
//@name      Bollinger BandWidth
//@short     BBW
//@placement pane
//@category  Volatility

// The standard "Bollinger BandWidth".
// Band width as a percentage of the basis: (upper − lower)/basis·100, plus its
// highest (expansion) and lowest (contraction) values over a longer window.
const length = input.int('length', 'Length', 20, { min: 1, max: 5000 })
const src = input.source('source', 'Source', 'close')
const mult = input.float('mult', 'StdDev', 2, { min: 0.001, max: 50, step: 0.1 })
const expansionLength = input.int('expansion', 'Highest Expansion Length', 125, { min: 1, max: 5000, legend: false })
const contractionLength = input.int('contraction', 'Lowest Contraction Length', 125, { min: 1, max: 5000, legend: false })

const basis = ta.sma(src, length)
const dev = ta.stdev(src, length)
const bbw = basis.map((b, i) => (b === null || dev[i] === null || b === 0 ? null : ((2 * mult * dev[i]) / b) * 100))

plot(bbw, { name: 'bbw', color: '#2962FF' })
plot(ta.highest(bbw, expansionLength), { name: 'expansion', color: '#F2364580' })
plot(ta.lowest(bbw, contractionLength), { name: 'contraction', color: '#08998180' })
