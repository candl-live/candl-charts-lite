//@version   4
//@name      Money Flow Index
//@short     MFI
//@placement pane
//@category  Volume
//@needs     volume
//@range     0 100

// The standard "Money flow index", which calls
// ta.mfi(hlc3, length). Its documented form:
//   upper = Σ volume × (change(hlc3) <= 0 ? 0 : hlc3)   over length bars
//   lower = Σ volume × (change(hlc3) >= 0 ? 0 : hlc3)
//   mfi   = 100 − 100 / (1 + upper / lower)
// The first bar has no change; the original's `na <= 0` is false, so that bar's flow
// counts on both sides, and the first value lands on bar length − 1.
// No negative flow in the window reads 100.
const period = input.int('period', 'Length', 14, { min: 1, max: 2000 })

const pos = new Array(bar_count).fill(0)
const neg = new Array(bar_count).fill(0)
for (let i = 0; i < bar_count; i++) {
  const flow = hlc3[i] * volume[i]
  const d = i > 0 ? hlc3[i] - hlc3[i - 1] : NaN
  if (!(d <= 0)) pos[i] = flow
  if (!(d >= 0)) neg[i] = flow
}
// Summed per window rather than with ta.sum: a sliding sum leaves floating-point
// residue after a flat stretch, and "no negative flow" must be exactly 0.
const values = new Array(bar_count).fill(null)
for (let i = period - 1; i < bar_count; i++) {
  let p = 0
  let n = 0
  for (let j = i - period + 1; j <= i; j++) {
    p += pos[j]
    n += neg[j]
  }
  if (Number.isFinite(p) && Number.isFinite(n)) values[i] = n === 0 ? 100 : 100 - 100 / (1 + p / n)
}

plot(values, { name: 'mfi', color: '#7E57C2' })

hline(80, { name: 'Overbought', color: '#787B86' })
hline(50, { name: 'Middle Band', color: 'rgba(120, 123, 134, 0.5)' })
hline(20, { name: 'Oversold', color: '#787B86' })
bgfill(80, 20, { color: '#7E57C2', opacity: 0.1 })
