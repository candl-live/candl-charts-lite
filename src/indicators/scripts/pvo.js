//@version   3
//@name      Percentage Volume Oscillator
//@short     PVO
//@placement pane
//@category  Volume
//@needs     volume

// The standard "Percentage volume oscillator":
//   pvo    = 100 · (MA(volume, fast) − MA(volume, slow)) / MA(volume, slow)
//   signal = MA(pvo, signal length), histogram = pvo − signal
// Each MA is an EMA or an SMA (the oscillator and signal types are separate
// inputs). The histogram has the original's four colours: dark when it grew
// on the bar, light when it shrank, green above zero and red below.
const shortLength = input.int('short', 'Fast length', 12, { min: 1, max: 5000 })
const longLength = input.int('long', 'Slow length', 26, { min: 1, max: 5000 })
const signalLength = input.int('signal', 'Signal length', 9, { min: 1, max: 5000 })
const oscType = input.select('oscType', 'Oscillator MA type', ['EMA', 'SMA'], 'EMA', { legend: false })
const sigType = input.select('sigType', 'Signal MA type', ['EMA', 'SMA'], 'EMA', { legend: false })

const s = ta.ma(oscType, volume, shortLength)
const l = ta.ma(oscType, volume, longLength)
const pvo = s.map((x, i) => (x === null || l[i] === null || l[i] === 0 ? null : (100 * (x - l[i])) / l[i]))
const signal = ta.ma(sigType, pvo, signalLength)
const hist = pvo.map((p, i) => (p === null || signal[i] === null ? null : p - signal[i]))
// hist > hist[1] is false when the previous bar has no histogram (na).
const colors = hist.map((h, i) => {
  if (h === null) return null
  const grew = i > 0 && hist[i - 1] !== null && h > hist[i - 1]
  return h >= 0 ? (grew ? '#26A69A' : '#B2DFDB') : (grew ? '#FFCDD2' : '#FF5252')
})

hline(0, { name: 'Zero', color: 'rgba(120, 123, 134, 0.5)' })
histogram(hist, { name: 'histogram', color: '#26A69A', signed: true, colors })
plot(pvo, { name: 'pvo', color: '#2962FF' })
plot(signal, { name: 'signal', color: '#FF6D00' })
