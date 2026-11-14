//@version   3
//@name      Percentage Price Oscillator
//@short     PPO
//@placement pane
//@category  Oscillators

// The standard "Price oscillator".
//   ppo       = 100 · (MA(fast) − MA(slow)) / MA(slow)
//   signal    = MA(ppo, signal length)
//   histogram = ppo − signal
// Each MA is an EMA by default, or an SMA when chosen. The signal EMA seeds on
// the first valid PPO values, as ta.ema does over a leading na stretch.
const src = input.source('source', 'Source', 'close')
const fast = input.int('fast', 'Fast length', 12, { min: 1, max: 500 })
const slow = input.int('slow', 'Slow length', 26, { min: 1, max: 500 })
const signalLength = input.int('signal', 'Signal length', 9, { min: 1, max: 500 })
const oscType = input.select('oscType', 'Oscillator MA type', ['EMA', 'SMA'], 'EMA', { legend: false })
const sigType = input.select('sigType', 'Signal MA type', ['EMA', 'SMA'], 'EMA', { legend: false })

const f = ta.ma(oscType, src, fast)
const s = ta.ma(oscType, src, slow)
const ppo = f.map((x, i) => (x === null || s[i] === null || s[i] === 0 ? null : (100 * (x - s[i])) / s[i]))
const signal = ta.ma(sigType, ppo, signalLength)
const hist = ppo.map((p, i) => (p === null || signal[i] === null ? null : p - signal[i]))

// The original's four histogram shades: a strong color while the histogram
// moves away from zero, a pale one while it moves back toward it. The first
// bar has no previous one and counts as not rising.
const colors = hist.map((h, i) => {
  if (h === null) return null
  const prev = i > 0 ? hist[i - 1] : null
  const rising = prev !== null && h > prev
  return h >= 0 ? (rising ? '#26A69A' : '#B2DFDB') : (rising ? '#FFCDD2' : '#FF5252')
})

hline(0, { name: 'Zero', color: 'rgba(120, 123, 134, 0.5)' })
histogram(hist, { name: 'histogram', color: '#26A69A', colors })
plot(ppo, { name: 'ppo', color: '#2962FF' })
plot(signal, { name: 'signal', color: '#FF6D00' })
