//@version   4
//@name      Median
//@short     Median
//@placement overlay
//@category  Bands & channels

// The standard "Median".
// The median of the source over n bars by nearest rank (the ceil(n/2)-th
// smallest value of the window), bands mult·ATR above and below it,
// and EMA(median, n). The space between the median and its EMA is filled
// lime while the median is above the EMA, fuchsia otherwise.
const src = input.source('source', 'Median Source', 'hl2')
const length = input.int('length', 'Median Length', 3, { min: 1, max: 500 })
const atrLength = input.int('atrLength', 'ATR Length', 14, { min: 1, max: 500 })
const mult = input.float('mult', 'ATR Multiplier', 2, { min: 0, max: 50, step: 0.1 })

// The nearest rank is always one of the window's own values; ta.median averages
// the two middle values for an even n, which this indicator does not.
const median = ta.percentile_nearest_rank(src, length, 50)

const atr = ta.atr(high, low, close, atrLength)
const upper = median.map((m, i) => (m === null || atr[i] === null ? null : m + mult * atr[i]))
const lower = median.map((m, i) => (m === null || atr[i] === null ? null : m - mult * atr[i]))
const avg = ta.ema(median, length)

// Each fill segment takes the colour of its right-hand bar; a fill here has one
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
