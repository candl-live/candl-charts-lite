//@version   2
//@name      SMI Ergodic Indicator
//@short     SMII
//@placement pane
//@category  Oscillators
//@range     -1 1

// SMI Ergodic = ta.tsi(close, short, long) (−1…1, not scaled to percent, as
// The original plots it); signal = EMA(SMI, signal length).
const longLen = input.int('long', 'Long Length', 20, { min: 1, max: 500 })
const shortLen = input.int('short', 'Short Length', 5, { min: 1, max: 500 })
const sigLen = input.int('signal', 'Signal Line Length', 5, { min: 1, max: 500 })

const erg = ta.tsi(close, shortLen, longLen)
const sig = ta.ema(erg, sigLen)

plot(erg, { name: 'smi', color: '#2962FF' })
plot(sig, { name: 'signal', color: '#FF6D00' })
