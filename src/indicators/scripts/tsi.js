//@version   1
//@name      True Strength Index
//@short     TSI
//@placement pane
//@category  Oscillators
//@range     -100 100

// TSI = 100 · ema(ema(Δclose, long), short) / ema(ema(|Δclose|, long), short);
// signal = EMA(TSI, signal length).
const longLen = input.int('long', 'Long Length', 25, { min: 1, max: 500 })
const shortLen = input.int('short', 'Short Length', 13, { min: 1, max: 500 })
const sigLen = input.int('signal', 'Signal Length', 13, { min: 1, max: 500 })

const tsi = ta.tsi(close, shortLen, longLen).map((x) => (x === null ? null : 100 * x))
const signal = ta.ema(tsi, sigLen)

plot(tsi, { name: 'tsi', color: '#2962FF' })
plot(signal, { name: 'signal', color: '#E91E63' })
hline(0, { name: 'Zero', color: '#787B86' })
