//@version   3
//@name      Time Weighted Average Price
//@short     TWAP
//@placement overlay
//@category  Moving averages

// The standard "Time-weighted average price":
// the running mean of the source (ohlc4 by default) since the start of the
// current anchor period, restarting on the period's first bar
// (timeframe.change(anchor)). The chart's first bar starts a period too.
// The original's anchor is any timeframe; these are its common choices.
// Periods follow UTC, as the original's do for 24h crypto markets: days start
// 00:00 UTC, weeks Monday 00:00, intraday periods count from midnight. An
// anchor shorter than the chart's bars restarts on every bar.
const anchor = input.select('anchor', 'Anchor Period', ['1 day', '1 week', '1 month', '1 hour', '2 hours', '4 hours', '12 hours', '3 months', '6 months', '12 months'], '1 day')
const src = input.source('source', 'Source', 'ohlc4')
const offset = input.int('offset', 'Offset', 0, { min: -500, max: 500, legend: false })

const HOUR = 3600000
const DAY = 24 * HOUR
const periodOf = (t) => {
  const d = new Date(t)
  const months = d.getUTCFullYear() * 12 + d.getUTCMonth()
  switch (anchor) {
    case '1 hour': return Math.floor(t / HOUR)
    case '2 hours': return Math.floor(t / (2 * HOUR))
    case '4 hours': return Math.floor(t / (4 * HOUR))
    case '12 hours': return Math.floor(t / (12 * HOUR))
    case '1 week': return Math.floor((Math.floor(t / DAY) + 3) / 7) // 1970-01-01 was a Thursday; weeks start Monday
    case '1 month': return months
    case '3 months': return Math.floor(months / 3)
    case '6 months': return Math.floor(months / 6)
    case '12 months': return Math.floor(months / 12)
    default: return Math.floor(t / DAY)
  }
}

const values = new Array(bar_count).fill(null)
let period = null
let sum = 0
let n = 0
for (let i = 0; i < bar_count; i++) {
  const p = periodOf(time[i])
  if (p !== period) {
    period = p
    sum = 0
    n = 0
  }
  if (!Number.isFinite(src[i])) continue
  sum += src[i]
  n += 1
  values[i] = sum / n
}

plot(values, { name: 'twap', color: '#DD7A28', offset })
