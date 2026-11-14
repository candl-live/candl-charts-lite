//@version   1
//@name      Envelope
//@short     Env
//@placement overlay
//@category  Bands & channels

// Basis = SMA (or EMA when Exponential is on) of the source; the bands sit a
// fixed percentage above and below it: basis·(1 ± percent/100).
const length = input.int('length', 'Length', 20, { min: 1, max: 500 })
const percent = input.float('percent', 'Percent', 10, { min: 0, max: 100, step: 0.1 })
const src = input.source('source', 'Source', 'close')
const exponential = input.bool('exponential', 'Exponential', false)

const basis = exponential ? ta.ema(src, length) : ta.sma(src, length)
const k = percent / 100
const upper = basis.map((b) => (b === null ? null : b * (1 + k)))
const lower = basis.map((b) => (b === null ? null : b * (1 - k)))

fill(upper, lower, { name: 'background', color: '#2196F3', fillOpacity: 0.05 })
plot(basis, { name: 'basis', color: '#FF6D00' })
plot(upper, { name: 'upper', color: '#2962FF' })
plot(lower, { name: 'lower', color: '#2962FF' })
