//@version   3
//@name      Coppock Curve
//@short     Coppock Curve
//@placement pane
//@category  Oscillators

// The standard "Coppock curve".
// WMA(ROC(src, long) + ROC(src, short), wmaLength). The original draws no zero line.
const wmaLength = input.int('wmaLength', 'WMA Length', 10, { min: 1, max: 500 })
const longRoc = input.int('longRoc', 'Long RoC Length', 14, { min: 1, max: 500 })
const shortRoc = input.int('shortRoc', 'Short RoC Length', 11, { min: 1, max: 500 })
const src = input.source('source', 'Source', 'close')

const a = ta.roc(src, longRoc)
const b = ta.roc(src, shortRoc)
const sum = a.map((x, i) => (x === null || b[i] === null ? null : x + b[i]))

plot(ta.wma(sum, wmaLength), { name: 'coppock', color: '#2962FF' })
