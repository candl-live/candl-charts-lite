//@version   2
//@name      Technical Ratings
//@short     Technicals
//@placement pane
//@category  Oscillators

// The standard "Technical ratings", with the
// ratings of its TechnicalRating library (v3).
// Each of 26 indicators votes +1 (buy), −1 (sell) or 0 (neutral):
//   - Moving averages: close above / below SMA and EMA 10, 20, 30, 50, 100
//     and 200, HMA 9 and VWMA 20; and the Ichimoku cloud (lines stacked
//     bullishly or bearishly with price beyond the conversion line).
//   - Oscillators: RSI 14, Stochastic 14/3/3, CCI 20, ADX/DMI 14, Awesome
//     Oscillator, Momentum 10, MACD 12/26/9, Stochastic RSI (against the
//     EMA 50 trend), Williams %R 14, Bull/Bear Power (EMA 13) and the
//     Ultimate Oscillator 7/14/28, each on its classic buy/sell rule.
// A vote that can't be taken yet (its indicator has no value) is left out
// of the average. The MA rating and the oscillator rating are the averages
// of their votes, and "All" is the mean of the two (or whichever exists).
// The columns run from −1 (strong sell) to +1 (strong buy); their colour
// fades from sell red through neutral grey to buy blue, and grows more
// opaque while the rating keeps strengthening (up to five bars).
// The ratings use the chart's timeframe: the original's "Indicator Timeframe",
// "Plot confirmed ratings only" (which only matters on a higher timeframe)
// and its multi-timeframe table need other timeframes' data, which charts
// here don't have.
const ratingSignal = input.select('ratingSignal', 'Rating is based on', ['MAs', 'Oscillators', 'All'], 'All')

const COL_BUY = [91, 156, 246] // #5b9cf6
const COL_STRONG_BUY = [41, 98, 255] // #2962ff
const COL_NEUTRAL = [168, 173, 188] // #a8adbc
const COL_SELL = [239, 154, 154] // #ef9a9a
const COL_STRONG_SELL = [244, 67, 54] // #f44336
const LEVEL_WEAK = 0.1

const n = bar_count
// Series as plain numbers with NaN for na: like the original, any comparison with na is false.
const num = (series) => Array.from({ length: n }, (_, i) => (typeof series[i] === 'number' && Number.isFinite(series[i]) ? series[i] : NaN))
const prev = (series, i, k = 1) => (i - k >= 0 ? series[i - k] : NaN)

const hl2s = num(hl2)
const avg2 = (a, b) => a.map((x, i) => (x + b[i]) / 2)
const midpoint = (len) => avg2(num(ta.highest(high, len)), num(ta.lowest(low, len)))

// Ichimoku 9/26/52, unshifted: the cloud 26 bars back is lead[i − 26].
const con = midpoint(9)
const base = midpoint(26)
const lead1 = avg2(con, base)
const lead2 = midpoint(52)

// Full Stochastic 14/3/3 and Stochastic RSI 14/14/3/3 (the library's stochFull / stochRsi).
const kStoch = num(ta.sma(ta.stoch(close, high, low, 14), 3))
const dStoch = num(ta.sma(kStoch.map((x) => (Number.isNaN(x) ? null : x)), 3))
const rsiSeries = ta.rsi(close, 14)
const kStochRsi = num(ta.sma(ta.stoch(rsiSeries, rsiSeries, rsiSeries, 14), 3))
const dStochRsi = num(ta.sma(kStochRsi.map((x) => (Number.isNaN(x) ? null : x)), 3))

// ta.dmi(14, 14): its true range has no value on the first bar, and
// the DIs hold their last value through a zero range (fixnan).
const trueRange = num(ta.tr(high, low, close))
trueRange[0] = NaN
const plusDM = new Array(n).fill(NaN)
const minusDM = new Array(n).fill(NaN)
for (let i = 1; i < n; i++) {
  const up = high[i] - high[i - 1]
  const down = low[i - 1] - low[i]
  plusDM[i] = up > down && up > 0 ? up : 0
  minusDM[i] = down > up && down > 0 ? down : 0
}
const nul = (series) => series.map((x) => (Number.isNaN(x) ? null : x))
const trRma = num(ta.rma(nul(trueRange), 14))
const fixnan = (series) => {
  let last = NaN
  return series.map((x) => (Number.isFinite(x) ? (last = x) : last))
}
const diP = fixnan(num(ta.rma(nul(plusDM), 14)).map((x, i) => (100 * x) / trRma[i]))
const diN = fixnan(num(ta.rma(nul(minusDM), 14)).map((x, i) => (100 * x) / trRma[i]))
const adx = num(ta.rma(nul(diP.map((p, i) => {
  const s = p + diN[i]
  return Math.abs(p - diN[i]) / (s === 0 ? 1 : s)
})), 14)).map((x) => 100 * x)

const emaFast = num(ta.ema(close, 12))
const emaSlow = num(ta.ema(close, 26))
const macd = emaFast.map((x, i) => x - emaSlow[i])
const signal = num(ta.ema(nul(macd), 9))
const ema13 = num(ta.ema(close, 13))
const bullPower = ema13.map((e, i) => high[i] - e)
const bearPower = ema13.map((e, i) => low[i] - e)
const rsi = num(rsiSeries)
const cci = num(ta.cci(close, 20))
const mom = num(ta.mom(close, 10))
const priceAvg = num(ta.ema(close, 50))

// Ultimate Oscillator 7/14/28: buying pressure over true range, summed.
const bp = new Array(n).fill(NaN)
const uoRange = new Array(n).fill(NaN)
for (let i = 1; i < n; i++) {
  const tMin = Math.min(low[i], close[i - 1])
  bp[i] = close[i] - tMin
  uoRange[i] = Math.max(high[i], close[i - 1]) - tMin
}
const uoAvg = (len) => {
  const a = num(ta.sum(nul(bp), len))
  const b = num(ta.sum(nul(uoRange), len))
  return a.map((x, i) => (b[i] === 0 ? NaN : x / b[i]))
}
const uo1 = uoAvg(7)
const uo2 = uoAvg(14)
const uo3 = uoAvg(28)
const uo = uo1.map((a, i) => (100 * (4 * a + 2 * uo2[i] + uo3[i])) / 7)

// Williams %R 14.
const hh = num(ta.highest(high, 14))
const ll = num(ta.lowest(low, 14))
const wr = hh.map((h, i) => (h === ll[i] ? NaN : (100 * (close[i] - h)) / (h - ll[i])))

// Awesome Oscillator: SMA 5 − SMA 34 of hl2.
const aoSlow = num(ta.sma(hl2s, 34))
const ao = num(ta.sma(hl2s, 5)).map((x, i) => x - aoSlow[i])

const sign = (x) => (Number.isNaN(x) ? NaN : Math.sign(x))
const vote = (src, bull, bear) => (Number.isNaN(src) ? NaN : bull ? 1 : bear ? -1 : 0)
const mean = (votes) => {
  let sum = 0
  let count = 0
  for (const v of votes) {
    if (Number.isNaN(v)) continue
    sum += v
    count++
  }
  return count === 0 ? NaN : sum / count
}

const MAS = [10, 20, 30, 50, 100, 200]
const maSeries = [
  ...MAS.map((len) => num(ta.sma(close, len))),
  ...MAS.map((len) => num(ta.ema(close, len))),
  num(ta.hma(close, 9)),
  num(ta.vwma(close, volume, 20)),
]

const ratingTotal = new Array(n).fill(null)
const ratingOther = new Array(n).fill(null)
const ratingMA = new Array(n).fill(null)
for (let i = 0; i < n; i++) {
  const c = close[i]
  const maVotes = maSeries.map((ma) => sign(c - ma[i]))
  const l1 = prev(lead1, i, 26)
  const l2 = prev(lead2, i, 26)
  maVotes.push(vote(lead2[i],
    l1 > l2 && base[i] > l1 && con[i] > base[i] && c > con[i],
    l1 < l2 && base[i] < l1 && con[i] < base[i] && c < con[i]))
  const ma = mean(maVotes)

  const downTrend = c < priceAvg[i]
  const upTrend = c > priceAvg[i]
  const aoUp = ao[i] > 0 && prev(ao, i) <= 0
  const aoDown = ao[i] < 0 && prev(ao, i) >= 0
  const other = mean([
    vote(prev(rsi, i), rsi[i] < 30 && prev(rsi, i) < rsi[i], rsi[i] > 70 && prev(rsi, i) > rsi[i]),
    vote(prev(dStoch, i), kStoch[i] < 20 && dStoch[i] < 20 && kStoch[i] > dStoch[i], kStoch[i] > 80 && dStoch[i] > 80 && kStoch[i] < dStoch[i]),
    vote(prev(cci, i), cci[i] < -100 && cci[i] > prev(cci, i), cci[i] > 100 && cci[i] < prev(cci, i)),
    vote(adx[i], adx[i] > 20 && adx[i] > prev(adx, i) && diP[i] > diN[i], adx[i] > 20 && adx[i] > prev(adx, i) && diP[i] < diN[i]),
    vote(prev(ao, i),
      aoUp || (ao[i] > 0 && prev(ao, i) > 0 && ao[i] > prev(ao, i) && prev(ao, i, 2) > prev(ao, i)),
      aoDown || (ao[i] < 0 && prev(ao, i) < 0 && ao[i] < prev(ao, i) && prev(ao, i, 2) < prev(ao, i))),
    vote(prev(mom, i), mom[i] > prev(mom, i), mom[i] < prev(mom, i)),
    vote(signal[i], macd[i] > signal[i], macd[i] < signal[i]),
    vote(priceAvg[i],
      downTrend && kStochRsi[i] < 20 && dStochRsi[i] < 20 && kStochRsi[i] > dStochRsi[i],
      upTrend && kStochRsi[i] > 80 && dStochRsi[i] > 80 && kStochRsi[i] < dStochRsi[i]),
    vote(prev(wr, i), wr[i] < -80 && wr[i] > prev(wr, i), wr[i] > -20 && wr[i] < prev(wr, i)),
    vote(priceAvg[i],
      upTrend && bearPower[i] < 0 && bearPower[i] > prev(bearPower, i),
      downTrend && bullPower[i] > 0 && bullPower[i] < prev(bullPower, i)),
    vote(uo[i], uo[i] > 70, uo[i] < 30),
  ])

  const hasMa = !Number.isNaN(ma)
  const hasOther = !Number.isNaN(other)
  if (hasMa) ratingMA[i] = ma
  if (hasOther) ratingOther[i] = other
  if (hasMa && hasOther) ratingTotal[i] = (ma + other) / 2
  else if (hasMa || hasOther) ratingTotal[i] = hasMa ? ma : other
}

const rating = ratingSignal === 'MAs' ? ratingMA : ratingSignal === 'Oscillators' ? ratingOther : ratingTotal

// The library's countRising(): 1–5 while the rating's size keeps growing
// (or holding), stepping back on a weaker bar, 0 when there's no signal.
function countRising(values) {
  const out = new Array(n).fill(0)
  let result = 0
  for (let i = 0; i < n; i++) {
    const v = Math.abs(values[i])
    const p = i > 0 ? Math.abs(values[i - 1]) : NaN
    if (v === 0) result = 0
    else if (result !== null && v >= p) result = Math.min(5, result + 1)
    else if (result !== null && v < p) result = Math.max(1, result - 1)
    else result = null
    out[i] = result
  }
  return out
}
const valsBuy = rating.map((r) => (r !== null && r > LEVEL_WEAK ? r : 0))
const valsSell = rating.map((r) => (r !== null && r < -LEVEL_WEAK ? r : 0))
const risingBuys = countRising(valsBuy)
const fallingSells = countRising(valsSell)

// color.from_gradient(): a straight blend between two colours, clamped at the ends.
const blend = (value, bottom, top, from, to) => {
  const t = Math.max(0, Math.min(1, (value - bottom) / (top - bottom)))
  return from.map((x, k) => x + (to[k] - x) * t)
}
const colors = rating.map((r, i) => {
  if (r === null) return null
  const buyColor = blend(r, 0, 0.2, COL_NEUTRAL, COL_STRONG_BUY)
  const sellColor = blend(r, -0.2, 0, COL_STRONG_SELL, COL_NEUTRAL)
  const [red, green, blue] = blend(r, -0.2, 0.2, sellColor, buyColor).map(Math.round)
  const level = r > LEVEL_WEAK ? risingBuys[i] : r < -LEVEL_WEAK ? fallingSells[i] : 0
  if (level === null) return null
  // color.new(gradColor, 50 − level·10): transparency in percent.
  return `rgba(${red}, ${green}, ${blue}, ${(50 + level * 10) / 100})`
})

plot(rating, { name: 'rating', style: 'columns', color: '#a8adbc', colors })

const rgba = ([r, g, b], a) => `rgba(${r}, ${g}, ${b}, ${a})`
hline(1, { name: 'Strong Buy', color: rgba(COL_BUY, 0.5), dash: 'solid' })
hline(0.5, { name: 'Buy', color: rgba(COL_BUY, 0.5), dash: 'dashed' })
hline(-1, { name: 'Strong Sell', color: rgba(COL_SELL, 0.5), dash: 'solid' })
hline(-0.5, { name: 'Sell', color: rgba(COL_SELL, 0.5), dash: 'dashed' })
