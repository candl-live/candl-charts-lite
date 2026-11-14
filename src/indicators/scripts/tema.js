//@version   1
//@name      Triple EMA
//@short     TEMA
//@placement overlay
//@category  Moving averages

// 3·e1 − 3·e2 + e3, where e1, e2, e3 are the EMA applied once, twice and three times.
const length = input.int('length', 'Length', 9, { min: 1, max: 500 })
const src = input.source('source', 'Source', 'close')

plot(ta.tema(src, length), { name: 'tema', color: '#2962FF' })
