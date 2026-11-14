//@version   4
//@name      Rate of Change
//@short     ROC
//@placement pane
//@category  Oscillators

// The standard "Rate of change".
// Percent change of the source vs `length` bars ago:
// 100 × (src − src[length]) / src[length]; no value on a zero base.
const period = input.int('period', 'Length', 9, { min: 1 })
const src = input.source('source', 'Source', 'close')

plot(ta.roc(src, period), { name: 'roc', color: '#2962FF' })

hline(0, { name: 'Zero Line', color: '#787B86' })
