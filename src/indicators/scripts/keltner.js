//@version   4
//@name      Keltner Channels
//@short     KC
//@placement overlay
//@category  Bands & channels

// The standard "Keltner channels".
// basis = EMA(source, length) (or SMA with "Use Exponential MA" off), and the
// bands sit `mult` ranges above and below it. The range is, by "Bands Style":
// ATR over its own "ATR Length" (10, not the basis length), the bar's true
// range, or the RMA of high − low over `length`.
const period = input.int('period', 'Length', 20, { min: 1, max: 5000 })
const mult = input.float('mult', 'Multiplier', 2, { step: 0.1 })
const src = input.source('source', 'Source', 'close')
const useExp = input.bool('useExp', 'Use Exponential MA', true, { legend: false })
const bandsStyle = input.select('bandsStyle', 'Bands Style', ['Average True Range', 'True Range', 'Range'], 'Average True Range', { legend: false })
const atrLength = input.int('atrLength', 'ATR Length', 10, { min: 1, max: 5000, legend: false })

const basis = useExp ? ta.ema(src, period) : ta.sma(src, period)
// ta.tr(true): the first bar, with no previous close, uses high − low.
const range = bandsStyle === 'True Range' ? ta.tr(high, low, close)
  : bandsStyle === 'Average True Range' ? ta.atr(high, low, close, atrLength)
    : ta.rma(high.map((h, i) => h - low[i]), period)
const band = (sign) => basis.map((b, i) => (b === null || range[i] === null ? null : b + sign * range[i] * mult))
const upper = band(1)
const lower = band(-1)

plot(upper, { name: 'upper', color: '#8D6E63' })
plot(basis, { name: 'basis', color: '#8D6E63' })
plot(lower, { name: 'lower', color: '#8D6E63' })
fill(upper, lower, { name: 'background', color: '#8D6E63', fillOpacity: 0.05 })
