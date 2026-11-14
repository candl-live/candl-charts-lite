//@version   3
//@name      Connors RSI
//@short     CRSI
//@placement pane
//@category  Oscillators
//@range     0 100

// The standard "Connors RSI".
// Average of three parts: RSI(src, 3), RSI of the up/down streak (2), and the
// percent rank of the 1-bar ROC over the previous 100 bars. The streak counts
// consecutive rises (+1, +2, …) or falls (−1, −2, …), 0 on an unchanged bar.
const rsiLength = input.int('rsiLength', 'RSI Length', 3, { min: 1, max: 500 })
const streakLength = input.int('streakLength', 'UpDown Length', 2, { min: 1, max: 500 })
const rocLength = input.int('rocLength', 'ROC Length', 100, { min: 1, max: 500 })
const src = input.source('source', 'Source', 'close')

// Streak, as the original's: s == s[1] → 0; rising continues a positive streak or starts
// at 1; anything else (including the first bar, where s[1] is na) continues a
// negative streak or starts at −1.
const streak = new Array(bar_count).fill(null)
let prev = 0
for (let i = 0; i < bar_count; i++) {
  const s = src[i]
  const p = i > 0 ? src[i - 1] : NaN
  let ud
  if (na(s)) ud = null
  else if (s === p) ud = 0
  else if (s > p) ud = prev <= 0 ? 1 : prev + 1
  else ud = prev >= 0 ? -1 : prev - 1
  streak[i] = ud
  prev = ud === null ? 0 : ud
}

// ta.percentrank: % of the previous `len` values that are ≤ the current one.
function percentrank(series, len) {
  const out = new Array(series.length).fill(null)
  for (let i = len; i < series.length; i++) {
    const cur = series[i]
    if (cur === null) continue
    let count = 0
    let ok = true
    for (let k = 1; k <= len; k++) {
      const v = series[i - k]
      if (v === null) { ok = false; break }
      if (v <= cur) count++
    }
    if (ok) out[i] = (100 * count) / len
  }
  return out
}

const r1 = ta.rsi(src, rsiLength)
const r2 = ta.rsi(streak, streakLength)
const pr = percentrank(ta.roc(src, 1), rocLength)
const values = r1.map((a, i) => (a === null || r2[i] === null || pr[i] === null ? null : (a + r2[i] + pr[i]) / 3))

plot(values, { name: 'crsi', color: '#2962FF' })
hline(70, { name: 'Upper Band', color: '#787B86' })
hline(50, { name: 'Middle Band', color: '#787B8680' })
hline(30, { name: 'Lower Band', color: '#787B86' })
bgfill(70, 30, { color: '#2196F3', opacity: 0.1 })
