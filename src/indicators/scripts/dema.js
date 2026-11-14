//@version   1
//@name      Double EMA
//@short     DEMA
//@placement overlay
//@category  Moving averages

// 2·EMA(src, n) − EMA(EMA(src, n), n): less lag than a plain EMA.
const length = input.int('length', 'Length', 9, { min: 1, max: 500 })
const src = input.source('source', 'Source', 'close')

plot(ta.dema(src, length), { name: 'dema', color: '#43A047' })
