//@version   3
//@name      Directional Movement Index
//@short     DMI
//@placement pane
//@category  Trend
//@range     0 100

// The standard "Directional movement index".
// +DM / −DM from high and low changes, RMA-smoothed against RMA(TR) to give
// ±DI = 100·rma(±DM)/rma(TR). ADX = 100·rma(|+DI − −DI| / (+DI + −DI), adxLen).
// ta.tr is na on the first bar, so everything starts at bar 1. A DI
// that comes out na (zero TR) holds its last value (fixnan).
const adxLength = input.int('adxLength', 'ADX Smoothing', 14, { min: 1, max: 5000 })
const diLength = input.int('diLength', 'DI Length', 14, { min: 1, max: 5000 })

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

const trur = ta.rma(tr, diLength)
const smPlus = ta.rma(plusDM, diLength)
const smMinus = ta.rma(minusDM, diLength)

const plus = new Array(bar_count).fill(null)
const minus = new Array(bar_count).fill(null)
const dx = new Array(bar_count).fill(null)
let lastPlus = null
let lastMinus = null
for (let i = 0; i < bar_count; i++) {
  const t = trur[i]
  if (t !== null && t !== 0 && smPlus[i] !== null) lastPlus = (100 * smPlus[i]) / t
  if (t !== null && t !== 0 && smMinus[i] !== null) lastMinus = (100 * smMinus[i]) / t
  plus[i] = lastPlus
  minus[i] = lastMinus
  if (lastPlus === null || lastMinus === null) continue
  const total = lastPlus + lastMinus
  dx[i] = Math.abs(lastPlus - lastMinus) / (total === 0 ? 1 : total)
}
const adx = ta.rma(dx, adxLength).map((x) => (x === null ? null : 100 * x))

plot(adx, { name: 'adx', color: '#F50057' })
plot(plus, { name: 'plus', color: '#2962FF' })
plot(minus, { name: 'minus', color: '#FF6D00' })
