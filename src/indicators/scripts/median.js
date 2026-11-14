//@version   3
//@name      Median
//@short     Median
//@placement overlay
//@category  Bands & channels

// The standard "Median".
// The median of the source over n bars (the original's percentile_nearest_rank at 50%,
// i.e. the ceil(n/2)-th smallest value), bands mult·ATR above and below it,
// and EMA(median, n). The space between the median and its EMA is filled
// lime while the median is above the EMA, fuchsia otherwise.
const src = input.source('source', 'Median Source', 'hl2')
const length = input.int('length', 'Median Length', 3, { min: 1, max: 500 })
const atrLength = input.int('atrLength', 'ATR Length', 14, { min: 1, max: 500 })
const mult = input.float('mult', 'ATR Multiplier', 2, { min: 0, max: 50, step: 0.1 })

// ta.percentile_nearest_rank(src, n, 50); ta.median averages the two
// middle values for an even n, which the original's Median does not.
const rank = Math.max(1, Math.ceil(length / 2))
const median = new Array(bar_count).fill(null)
const buf = []
for (let t = length - 1; t < bar_count; t++) {
  buf.length = 0
  for (let j = t - length + 1; j <= t; j++) {
    if (!Number.isFinite(src[j])) break
    buf.push(src[j])
  }
  if (buf.length !== length) continue
  buf.sort((a, b) => a - b)
  median[t] = buf[rank - 1]
}

const atr = ta.atr(high, low, close, atrLength)
const upper = median.map((m, i) => (m === null || atr[i] === null ? null : m + mult * atr[i]))
const lower = median.map((m, i) => (m === null || atr[i] === null ? null : m - mult * atr[i]))
const avg = ta.ema(median, length)

// The original colours each fill segment by its right-hand bar; a fill here has one
// colour, so it is split in two: the lime one covers the segments that end on
// a bar where the median is above its EMA, the fuchsia one the rest.
const above = median.map((m, i) => m !== null && avg[i] !== null && m > avg[i])
const valid = median.map((m, i) => m !== null && avg[i] !== null)
const part = (want) => median.map((m, i) => {
  if (!valid[i]) return null
  const here = above[i] === want
  const next = i + 1 < bar_count && valid[i + 1] && above[i + 1] === want
  return here || next ? m : null
})
const partAvg = (series) => series.map((m, i) => (m === null ? null : avg[i]))
const upFill = part(true)
const downFill = part(false)

const medianColor = '#F23645'
plot(median, { name: 'median', color: medianColor, lineWidth: 3 })
plot(upper, { name: 'upper', color: '#00E676' })
plot(lower, { name: 'lower', color: '#E040FB' })
plot(avg, { name: 'median ema', color: '#2196F3' })
fill(upFill, partAvg(upFill), { name: 'fill above', color: '#00E676', fillOpacity: 0.9 })
fill(downFill, partAvg(downFill), { name: 'fill below', color: '#E040FB', fillOpacity: 0.9 })
