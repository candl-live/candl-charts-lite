//@version   2
//@name      MA Cross
//@short     MA Cross
//@placement overlay
//@category  Moving averages

// The standard MA Cross: a short and a long SMA of close, and a
// cross mark at the short MA's value on every bar where they cross.
const shortLen = input.int('shortLength', 'Short MA Length', 9, { min: 1, max: 500 })
const longLen = input.int('longLength', 'Long MA Length', 21, { min: 1, max: 500 })

const shortMa = ta.sma(close, shortLen)
const longMa = ta.sma(close, longLen)
const up = ta.crossover(shortMa, longMa)
const down = ta.crossunder(shortMa, longMa)
const cross = shortMa.map((v, i) => (up[i] || down[i] ? v : null))

plot(shortMa, { name: 'short ma', color: '#FF6D00' })
plot(longMa, { name: 'long ma', color: '#43A047' })
plot(cross, { name: 'cross', color: '#2962FF', style: 'cross', lineWidth: 4 })
