//@version   4
//@name      Supertrend
//@short     Supertrend
//@placement overlay
//@category  Trend

// The standard "Supertrend", which calls the original's
// ta.supertrend (ported here from its documented reference implementation).
// Bands are hl2 ± factor·ATR, carried forward so they only tighten toward
// price (a band resets once the previous close crosses it). Direction is a
// downtrend (on the upper band) until ATR has a previous value; after that a
// downtrend turns up when close goes above the upper band, and an uptrend
// turns down when close goes below the lower band. The line is drawn green on
// the lower band in an uptrend and red on the upper band in a downtrend, each
// shaded toward the candle body's middle, and nothing is drawn on the first bar.
const period = input.int('period', 'ATR Length', 10, { min: 1, max: 5000 })
const mult = input.float('mult', 'Factor', 3, { min: 0.01, max: 100, step: 0.01 })

const atr = ta.atr(high, low, close, period)
const upperBand = new Array(bar_count).fill(null)
const lowerBand = new Array(bar_count).fill(null)
const up = new Array(bar_count).fill(null)
const down = new Array(bar_count).fill(null)
const bodyMiddle = new Array(bar_count).fill(null)

let prevST = null
for (let i = 0; i < bar_count; i++) {
  const a = atr[i]
  if (a === null) continue
  const mid = (high[i] + low[i]) / 2
  let ub = mid + mult * a
  let lb = mid - mult * a
  // nz(band[1]): 0 before the first band.
  const pUpper = i > 0 && upperBand[i - 1] !== null ? upperBand[i - 1] : 0
  const pLower = i > 0 && lowerBand[i - 1] !== null ? lowerBand[i - 1] : 0
  const prevClose = i > 0 ? close[i - 1] : NaN
  lb = lb > pLower || prevClose < pLower ? lb : pLower
  ub = ub < pUpper || prevClose > pUpper ? ub : pUpper
  upperBand[i] = ub
  lowerBand[i] = lb

  let direction
  if (i === 0 || atr[i - 1] === null) direction = 1
  else if (prevST === pUpper) direction = close[i] > ub ? -1 : 1
  else direction = close[i] < lb ? 1 : -1
  const st = direction === -1 ? lb : ub
  prevST = st

  if (i === 0) continue // supertrend := barstate.isfirst ? na : supertrend
  if (direction < 0) up[i] = st
  else down[i] = st
  bodyMiddle[i] = (open[i] + close[i]) / 2
}

plot(up, { name: 'up trend', color: '#4CAF50' })
plot(down, { name: 'down trend', color: '#F23645' })
fill(up, bodyMiddle, { name: 'uptrend background', color: '#4CAF50', fillOpacity: 0.1 })
fill(down, bodyMiddle, { name: 'downtrend background', color: '#F23645', fillOpacity: 0.1 })
