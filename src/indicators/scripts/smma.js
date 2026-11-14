//@version   1
//@name      Smoothed Moving Average
//@short     SMMA
//@placement overlay
//@category  Moving averages

// Wilder's smoothing (RMA): seeded with SMA(src, n), then (prev·(n − 1) + src)/n.
const length = input.int('length', 'Length', 7, { min: 1, max: 500 })
const src = input.source('source', 'Source', 'close')

plot(ta.rma(src, length), { name: 'smma', color: '#673AB7' })
