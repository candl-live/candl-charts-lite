//@version   4
//@name      Hull Moving Average
//@short     HMA
//@placement overlay
//@category  Moving averages

// The standard "Hull moving average".
// WMA(2·WMA(src, n/2) − WMA(src, n), floor(√n)). Tracks price with much less
// lag than a plain MA while staying smooth. As in the the original, both the half
// length (integer division) and the root length round down.
const period = input.int('period', 'Length', 9, { min: 2, max: 500 })
const src = input.source('source', 'Source', 'close')

const half = ta.wma(src, Math.floor(period / 2))
const full = ta.wma(src, period)
const raw = half.map((h, i) => (h === null || full[i] === null ? null : 2 * h - full[i]))

plot(ta.wma(raw, Math.floor(Math.sqrt(period))), { name: 'hma', color: '#2962FF' })
