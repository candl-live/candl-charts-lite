//@version   3
//@name      Stochastic RSI
//@short     Stoch RSI
//@placement pane
//@category  Oscillators
//@range     0 100

// The standard "Stochastic RSI".
// Stochastic of the RSI: raw = stoch(rsi, rsi, rsi, stochLength),
// %K = SMA(raw, K), %D = SMA(%K, D). A flat RSI window has no value.
const smoothK = input.int('smoothK', 'K', 3, { min: 1, max: 500 })
const smoothD = input.int('smoothD', 'D', 3, { min: 1, max: 500 })
const rsiLen = input.int('rsiLength', 'RSI Length', 14, { min: 1, max: 500 })
const stochLen = input.int('stochLength', 'Stochastic Length', 14, { min: 1, max: 500 })
const src = input.source('source', 'RSI Source', 'close')

const rsi = ta.rsi(src, rsiLen)
const k = ta.sma(ta.stoch(rsi, rsi, rsi, stochLen), smoothK)
const d = ta.sma(k, smoothD)

plot(k, { name: 'k', color: '#2962FF' })
plot(d, { name: 'd', color: '#FF6D00' })
hline(80, { name: 'Upper Band', color: '#787B86' })
hline(50, { name: 'Middle Band', color: '#787B8680' })
hline(20, { name: 'Lower Band', color: '#787B86' })
bgfill(80, 20, { color: '#2196F3', opacity: 0.1 })
