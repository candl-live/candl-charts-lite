//@version   4
//@name      Average Directional Index
//@short     ADX
//@placement pane
//@category  Trend
//@range     0 100

// The standard "Average directional index".
// Wilder's ADX. +DM is the up-move when it beats the down-move (else 0), and
// the reverse for −DM. Both and the true range are RMA-smoothed over the DI
// length; ±DI = 100 × DM / TR, holding its last value where TR is 0 (the original's
// fixnan). ADX = 100 × RMA(|+DI − −DI| / (+DI + −DI)) over the ADX smoothing
// length. ta.tr has no value on the first bar, so everything starts at
// bar 1. The original's ADX draws only the ADX line (the DI lines are in DMI).
const adxLength = input.int('adxLength', 'ADX Smoothing', 14, { min: 1, max: 5000 })
const period = input.int('period', 'DI Length', 14, { min: 1, max: 5000 })

const plusDM = new Array(bar_count).fill(null)
const minusDM = new Array(bar_count).fill(null)
for (let i = 1; i < bar_count; i++) {
  const up = high[i] - high[i - 1]
  const down = low[i - 1] - low[i]
  if (!Number.isFinite(up) || !Number.isFinite(down)) continue
  plusDM[i] = up > down && up > 0 ? up : 0
  minusDM[i] = down > up && down > 0 ? down : 0
}
const tr = ta.tr(high, low, close)
tr[0] = null

const trur = ta.rma(tr, period)
const smPlus = ta.rma(plusDM, period)
const smMinus = ta.rma(minusDM, period)

const dx = new Array(bar_count).fill(null)
let plus = null
let minus = null
for (let i = 0; i < bar_count; i++) {
  const t = trur[i]
  if (t !== null && t !== 0 && smPlus[i] !== null) plus = (100 * smPlus[i]) / t
  if (t !== null && t !== 0 && smMinus[i] !== null) minus = (100 * smMinus[i]) / t
  if (plus === null || minus === null) continue
  const sum = plus + minus
  dx[i] = Math.abs(plus - minus) / (sum === 0 ? 1 : sum)
}

plot(ta.rma(dx, adxLength).map((x) => (x === null ? null : 100 * x)), { name: 'adx', color: '#F23645' })
