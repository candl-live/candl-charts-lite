//@version   1
//@name      Chande Momentum Oscillator
//@short     ChandeMO
//@placement pane
//@category  Oscillators
//@range     -100 100

// 100·(ΣUp − ΣDown)/(ΣUp + ΣDown) over n bars of source-to-source changes
// (plain rolling sums, not Wilder smoothing). na when nothing moved.
const length = input.int('length', 'Length', 9, { min: 1, max: 500 })
const src = input.source('source', 'Source', 'close')

const ch = ta.change(src, 1)
const up = ta.sum(ch.map((m) => (m === null ? null : m >= 0 ? m : 0)), length)
const down = ta.sum(ch.map((m) => (m === null ? null : m >= 0 ? 0 : -m)), length)
const values = up.map((u, i) => {
  const d = down[i]
  return u === null || d === null || u + d === 0 ? null : (100 * (u - d)) / (u + d)
})

plot(values, { name: 'cmo', color: '#2962FF' })
hline(0, { name: 'Zero Line', color: '#787B86', dash: 'dashed' })
