//@version   4
//@name      Weighted Moving Average
//@short     WMA
//@placement overlay
//@category  Moving averages

// The standard "Weighted moving average".
// Linear weights 1..Length, newest heaviest.
const period = input.int('period', 'Length', 9, { min: 1, max: 500 })
const src = input.source('source', 'Source', 'close')
const offset = input.int('offset', 'Offset', 0, { min: -500, max: 500, legend: false })

plot(ta.wma(src, period), { name: 'wma', color: '#2196F3', offset })
