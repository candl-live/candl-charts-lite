//@version   4
//@name      Parabolic SAR
//@short     SAR
//@placement overlay
//@category  Trend

// The standard "Parabolic SAR".
// Port of ta.sar (Wilder's Parabolic SAR). Starts on bar 1 from the
// direction of close vs close[1]; the acceleration factor starts at `start`,
// grows by `increment` on each new extreme point up to `maximum`; on a flip
// the SAR jumps to the extreme point. The SAR never enters the prior two
// bars' range.
const start = input.float('start', 'Start', 0.02, { min: 0, max: 1, step: 0.01 })
const increment = input.float('increment', 'Increment', 0.02, { min: 0, max: 1, step: 0.01 })
const maximum = input.float('maximum', 'Max value', 0.2, { min: 0, max: 1, step: 0.01 })

const sar = new Array(bar_count).fill(null)
let result = NaN
let maxMin = NaN
let acceleration = NaN
let isBelow = false
for (let i = 1; i < bar_count; i++) {
  let isFirstTrendBar = false
  if (i === 1) {
    if (close[1] > close[0]) {
      isBelow = true
      maxMin = high[1]
      result = low[0]
    } else {
      isBelow = false
      maxMin = low[1]
      result = high[0]
    }
    isFirstTrendBar = true
    acceleration = start
  }
  result = result + acceleration * (maxMin - result)
  if (isBelow) {
    if (result > low[i]) {
      isFirstTrendBar = true
      isBelow = false
      result = Math.max(high[i], maxMin)
      maxMin = low[i]
      acceleration = start
    }
  } else if (result < high[i]) {
    isFirstTrendBar = true
    isBelow = true
    result = Math.min(low[i], maxMin)
    maxMin = high[i]
    acceleration = start
  }
  if (!isFirstTrendBar) {
    if (isBelow) {
      if (high[i] > maxMin) {
        maxMin = high[i]
        acceleration = Math.min(acceleration + increment, maximum)
      }
    } else if (low[i] < maxMin) {
      maxMin = low[i]
      acceleration = Math.min(acceleration + increment, maximum)
    }
  }
  if (isBelow) {
    result = Math.min(result, low[i - 1])
    if (i > 1) result = Math.min(result, low[i - 2])
  } else {
    result = Math.max(result, high[i - 1])
    if (i > 1) result = Math.max(result, high[i - 2])
  }
  sar[i] = Number.isFinite(result) ? result : null
}

plot(sar, { name: 'sar', color: '#78909C', style: 'cross' })
