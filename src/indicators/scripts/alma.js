//@version   3
//@name      Arnaud Legoux Moving Average
//@short     ALMA
//@placement overlay
//@category  Moving averages

// The standard "Arnaud Legoux moving average".
// A Gaussian-weighted MA of close: weights peak at offset·(n − 1) with width n / sigma,
// so a higher offset leans toward recent bars (less lag, less smoothing).
const length = input.int('length', 'Length', 9, { min: 1, max: 500 })
const offset = input.float('offset', 'Offset', 0.85, { min: 0, max: 1, step: 0.01 })
const sigma = input.float('sigma', 'Sigma', 6, { min: 0.1, max: 50, step: 0.1 })

plot(ta.alma(close, length, offset, sigma), { name: 'alma', color: '#2962FF' })
