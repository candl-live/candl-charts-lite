//@version   3
//@name      Know Sure Thing
//@short     KST
//@placement pane
//@category  Oscillators

// The standard "Know sure thing".
// KST = Σ w·SMA(ROC(close, r), s) with weights 1–4; signal = SMA(KST, 9).
const roc1 = input.int('roc1', 'ROC Length #1', 10, { min: 1, max: 500 })
const roc2 = input.int('roc2', 'ROC Length #2', 15, { min: 1, max: 500 })
const roc3 = input.int('roc3', 'ROC Length #3', 20, { min: 1, max: 500 })
const roc4 = input.int('roc4', 'ROC Length #4', 30, { min: 1, max: 500 })
const sma1 = input.int('sma1', 'SMA Length #1', 10, { min: 1, max: 500 })
const sma2 = input.int('sma2', 'SMA Length #2', 10, { min: 1, max: 500 })
const sma3 = input.int('sma3', 'SMA Length #3', 10, { min: 1, max: 500 })
const sma4 = input.int('sma4', 'SMA Length #4', 15, { min: 1, max: 500 })
const sigLength = input.int('signal', 'Signal Line Length', 9, { min: 1, max: 500 })

const parts = [
  [ta.sma(ta.roc(close, roc1), sma1), 1],
  [ta.sma(ta.roc(close, roc2), sma2), 2],
  [ta.sma(ta.roc(close, roc3), sma3), 3],
  [ta.sma(ta.roc(close, roc4), sma4), 4],
]
const kst = new Array(bar_count).fill(null)
for (let i = 0; i < bar_count; i++) {
  let acc = 0
  let ok = true
  for (const [s, w] of parts) {
    if (s[i] === null) { ok = false; break }
    acc += w * s[i]
  }
  if (ok) kst[i] = acc
}

plot(kst, { name: 'kst', color: '#009688' })
plot(ta.sma(kst, sigLength), { name: 'signal', color: '#F44336' })
hline(0, { name: 'Zero', color: '#787B86' })
