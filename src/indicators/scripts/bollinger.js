//@version   4
//@name      Bollinger Bands
//@short     BB
//@placement overlay
//@category  Bands & channels

// The standard "Bollinger Bands".
// basis = MA(source, length) of the chosen type (SMA by default);
// upper/lower = basis ± k × stdev(source, length). The deviation is always
// the population standard deviation around the SMA (ta.stdev), even
// when the basis is another MA type, exactly as the original computes it.
const period = input.int('period', 'Length', 20, { min: 1, max: 5000 })
const maType = input.ma('maType', 'Basis MA Type', 'SMA')
const src = input.source('source', 'Source', 'close')
const mult = input.float('stdDev', 'StdDev', 2, { min: 0.001, max: 50, step: 0.1 })
const offset = input.int('offset', 'Offset', 0, { min: -500, max: 500, legend: false })

const basis = ta.ma(maType, src, period, volume)
const dev = ta.stdev(src, period)
const band = (sign) => basis.map((b, i) => (b === null || dev[i] === null ? null : b + sign * mult * dev[i]))
const upper = band(1)
const lower = band(-1)

plot(basis, { name: 'basis', color: '#AB47BC', offset })
plot(upper, { name: 'upper', color: '#F23645', offset })
plot(lower, { name: 'lower', color: '#089981', offset })
fill(upper, lower, { name: 'background', color: '#AB47BC', fillOpacity: 0.05, offset })
