//@version   4
//@name      Momentum
//@short     Mom
//@placement pane
//@category  Oscillators

// The standard "Momentum".
// src − src[length]. No zero line is drawn.
const length = input.int('length', 'Length', 10, { min: 1 })
const src = input.source('source', 'Source', 'close')

plot(ta.mom(src, length), { name: 'mom', color: '#2962FF' })
