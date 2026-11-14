//@version   3
//@name      BBTrend
//@short     BBTrend
//@placement pane
//@category  Trend

// The standard "BBTrend".
// Compares a short and a long Bollinger Band on close:
//   (|lowerS − lowerL| − |upperS − upperL|) / middleS · 100
// Columns: strong green when positive and not falling, weak green when
// positive and falling, weak red when negative and rising, strong red when
// negative and not rising. Anything else (zero, or no previous value to
// compare with) is weak green, as the original's switch falls through to it.
const shortLength = input.int('short', 'Short BB Length', 20, { min: 1, max: 5000 })
const longLength = input.int('long', 'Long BB Length', 50, { min: 1, max: 5000 })
const mult = input.float('mult', 'StdDev', 2, { min: 0.001, max: 50, step: 0.25 })

const sMid = ta.sma(close, shortLength)
const sDev = ta.stdev(close, shortLength)
const lMid = ta.sma(close, longLength)
const lDev = ta.stdev(close, longLength)

// color.new(#089981 / #F23645, 25) for strong, 50 for weak.
const STRONG_UP = '#089981BF'
const WEAK_UP = '#08998180'
const STRONG_DOWN = '#F23645BF'
const WEAK_DOWN = '#F2364580'

const trend = new Array(bar_count).fill(null)
const colors = new Array(bar_count).fill(null)
for (let i = 0; i < bar_count; i++) {
  if (sMid[i] === null || lMid[i] === null || sDev[i] === null || lDev[i] === null || sMid[i] === 0) continue
  const sUp = sMid[i] + mult * sDev[i]
  const sLo = sMid[i] - mult * sDev[i]
  const lUp = lMid[i] + mult * lDev[i]
  const lLo = lMid[i] - mult * lDev[i]
  const v = ((Math.abs(sLo - lLo) - Math.abs(sUp - lUp)) / sMid[i]) * 100
  trend[i] = v
  // The original compares against bbTrend[1]; with no previous value both tests are false.
  const p = i > 0 ? trend[i - 1] : null
  colors[i] = p === null ? WEAK_UP
    : v > 0 && v >= p ? STRONG_UP
      : v > 0 && v < p ? WEAK_UP
        : v < 0 && v > p ? WEAK_DOWN
          : v < 0 && v <= p ? STRONG_DOWN
            : WEAK_UP
}

histogram(trend, { name: 'bbtrend', color: WEAK_UP, colors })
hline(0, { name: 'Zero Line', color: '#787B86', dash: 'dashed' })
