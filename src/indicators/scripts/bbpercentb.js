//@version   3
//@name      Bollinger Bands %b
//@short     BB %b
//@placement pane
//@category  Volatility

// The standard "Bollinger Bands %b".
// Where the source sits inside its Bollinger Bands: (src − lower)/(upper − lower).
// 1 is the upper band, 0 the lower; it can leave that range. A flat window
// (upper = lower) has no value, as the original's division by zero gives na.
const length = input.int('length', 'Length', 20, { min: 1, max: 5000 })
const src = input.source('source', 'Source', 'close')
const mult = input.float('mult', 'StdDev', 2, { min: 0.001, max: 50, step: 0.1 })

const basis = ta.sma(src, length)
const dev = ta.stdev(src, length)
const bbr = basis.map((b, i) => {
  if (b === null || dev[i] === null) return null
  const upper = b + mult * dev[i]
  const lower = b - mult * dev[i]
  return upper === lower ? null : (src[i] - lower) / (upper - lower)
})

// The original shades the middle (0…1) blue, above 1 red and below 0 green.
bgfill(1, 0, { color: '#2962FF', opacity: 0.1 })
bgfill(100, 1, { color: '#F23645', opacity: 0.1 })
bgfill(0, -100, { color: '#089981', opacity: 0.1 })
plot(bbr, { name: 'bbr', color: '#2962FF' })
hline(1, { name: 'Overbought', color: '#F2364580', dash: 'dashed' })
hline(0.5, { name: 'Middle Band', color: '#2962FF80', dash: 'dashed' })
hline(0, { name: 'Oversold', color: '#08998180', dash: 'dashed' })
