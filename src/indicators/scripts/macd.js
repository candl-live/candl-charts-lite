//@version   4
//@name      MACD
//@short     MACD
//@placement pane
//@category  Oscillators

// The standard "Moving average convergence divergence".
//   macd      = MA(source, fast) − MA(source, slow)   (EMA or SMA)
//   signal    = MA(macd, signal)                      (EMA or SMA)
//   histogram = macd − signal
// The EMAs seed with the SMA of their first `length` values, so the signal
// starts once it has `signal` MACD values. The histogram has the original's
// four colors: dark green / light green above zero (rising / not), light red /
// red below zero (rising / not).
const src = input.source('source', 'Source', 'close')
const fast = input.int('fast', 'Fast length', 12, { min: 1 })
const slow = input.int('slow', 'Slow length', 26, { min: 1 })
const signalLength = input.int('signal', 'Signal length', 9, { min: 1 })
const oscType = input.select('oscType', 'Oscillator MA type', ['EMA', 'SMA'], 'EMA', { legend: false })
const sigType = input.select('sigType', 'Signal MA type', ['EMA', 'SMA'], 'EMA', { legend: false })

const maFast = ta.ma(oscType, src, fast)
const maSlow = ta.ma(oscType, src, slow)
const macd = maFast.map((f, i) => (f === null || maSlow[i] === null ? null : f - maSlow[i]))
const signal = ta.ma(sigType, macd, signalLength)
const hist = macd.map((m, i) => (m === null || signal[i] === null ? null : m - signal[i]))

// hist > hist[1] is false when the previous bar has no histogram (na comparison).
const colors = hist.map((h, i) => {
  if (h === null) return null
  const prev = i > 0 ? hist[i - 1] : null
  const rising = prev !== null && h > prev
  return h >= 0 ? (rising ? '#26A69A' : '#B2DFDB') : (rising ? '#FFCDD2' : '#FF5252')
})

hline(0, { name: 'Zero Line', color: '#787B8680' })
// Histogram first so the lines draw on top of the bars.
histogram(hist, { name: 'histogram', color: '#26A69A', signed: true, colors })
plot(macd, { name: 'macd', color: '#2962FF' })
plot(signal, { name: 'signal', color: '#FF6D00' })
