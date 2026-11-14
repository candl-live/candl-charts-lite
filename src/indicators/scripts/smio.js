//@version   1
//@name      SMI Ergodic Oscillator
//@short     SMIO
//@placement pane
//@category  Oscillators

// SMI Ergodic Indicator minus its signal line, as a histogram:
// tsi(close, short, long) − EMA(tsi, signal length).
const longLen = input.int('long', 'Long Length', 20, { min: 1, max: 500 })
const shortLen = input.int('short', 'Short Length', 5, { min: 1, max: 500 })
const sigLen = input.int('signal', 'Signal Line Length', 5, { min: 1, max: 500 })

const erg = ta.tsi(close, shortLen, longLen)
const sig = ta.ema(erg, sigLen)
const osc = erg.map((e, i) => (e === null || sig[i] === null ? null : e - sig[i]))

histogram(osc, { name: 'smio', color: '#FF5252' })
