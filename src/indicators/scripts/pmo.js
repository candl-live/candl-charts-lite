//@version   3
//@name      Price Momentum Oscillator
//@short     PMO
//@placement pane
//@category  Oscillators

// The standard "Price momentum oscillator", which
// calls pmo() from the standard ta library:
//   roc    = 100 · (src − src[1]) / src[1]
//   pmo    = ewma(10 · ewma(roc, 2 / length1), 2 / length2)
//   signal = ewma(pmo, 2 / (signal length + 1))
// ewma is the library's smoother: alpha·x + (1 − alpha)·previous, where the
// previous value falls back to x itself, so it starts at its first valid
// input (not at 0, and not at an SMA like ta.ema), and restarts after a gap.
const src = input.source('source', 'Source', 'close')
const first = input.int('first', 'Length 1', 35, { min: 1, max: 500 })
const second = input.int('second', 'Length 2', 20, { min: 1, max: 500 })
const signalLength = input.int('signal', 'Signal length', 10, { min: 1, max: 500 })

function ewma(series, alpha) {
  const out = new Array(series.length).fill(null)
  let prev = null
  for (let i = 0; i < series.length; i++) {
    const x = series[i]
    if (x === null) { prev = null; continue }
    prev = prev === null ? x : alpha * x + (1 - alpha) * prev
    out[i] = prev
  }
  return out
}

const roc = ta.roc(src, 1)
const smoothed = ewma(roc, 2 / first).map((x) => (x === null ? null : 10 * x))
const pmo = ewma(smoothed, 2 / second)
const signal = ewma(pmo, 2 / (Math.max(1, signalLength) + 1))

plot(pmo, { name: 'pmo', color: '#2962FF' })
plot(signal, { name: 'signal', color: '#FF6D00' })
hline(0, { name: 'Zero', color: '#787B86' })
