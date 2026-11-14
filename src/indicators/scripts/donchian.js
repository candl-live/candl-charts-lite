//@version   4
//@name      Donchian Channels
//@short     DC
//@placement overlay
//@category  Bands & channels

// The standard "Donchian channels".
// Highest high and lowest low over the lookback, with the midpoint between them.
const period = input.int('period', 'Length', 20, { min: 1, max: 5000 })
const offset = input.int('offset', 'Offset', 0, { min: -500, max: 500 })

const upper = ta.highest(high, period)
const lower = ta.lowest(low, period)
const basis = upper.map((u, i) => (u === null || lower[i] === null ? null : (u + lower[i]) / 2))

plot(basis, { name: 'basis', color: '#FF6D00', offset })
plot(upper, { name: 'upper', color: '#2962FF', offset })
plot(lower, { name: 'lower', color: '#2962FF', offset })
fill(upper, lower, { name: 'background', color: '#2196F3', fillOpacity: 0.05, offset })
