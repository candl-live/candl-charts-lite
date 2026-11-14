//@version   4
//@name      Stochastic Oscillator
//@short     Stoch
//@placement pane
//@category  Oscillators
//@range     0 100

// The standard "Stochastic".
// raw %K = 100 × (close − lowest low) / (highest high − lowest low) over the
// %K length (ta.stoch: no value on a flat window), %K = SMA(raw %K, %K
// smoothing), %D = SMA(%K, %D smoothing). The original's default %K smoothing
// is 1, i.e. the raw (fast) %K.
const kPeriod = input.int('kPeriod', '%K Length', 14, { min: 1 })
const smooth = input.int('smooth', '%K Smoothing', 1, { min: 1 })
const dPeriod = input.int('dPeriod', '%D Smoothing', 3, { min: 1 })

const k = ta.sma(ta.stoch(close, high, low, kPeriod), smooth)
const d = ta.sma(k, dPeriod)

plot(k, { name: 'k', color: '#2962FF' })
plot(d, { name: 'd', color: '#FF6D00' })

hline(80, { name: 'Upper Band', color: '#787B86' })
hline(50, { name: 'Middle Band', color: '#787B8680' })
hline(20, { name: 'Lower Band', color: '#787B86' })
bgfill(80, 20, { color: '#2196F3', opacity: 0.1 })
