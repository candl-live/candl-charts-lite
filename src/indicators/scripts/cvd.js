//@version   4
//@name      Cumulative Volume Delta
//@short     CVD
//@placement pane
//@category  Volume
//@needs     volume

// The standard "Cumulative volume delta", from
// the standard ta library, requestVolumeDelta(lowerTimeframe, anchor):
// the running sum of each bar's volume delta (up − down volume), restarting
// at 0 on the first bar of every anchor period (timeframe.change(anchor)) and
// on the chart's first bar. A bar without volume leaves the sum undefined
// until the next period, as in the library. The original draws each bar as a
// candle from the previous CVD (0 on a new period) to this bar's; this draws
// the close, teal when the bar's CVD rose or held and red when it fell.
// The "1 tick" data aggregation needs tick data, which candles don't have.
const anchor = input.select('anchor', 'Anchor period', ['1 day', '1 week', '1 month', '1 hour', '2 hours', '4 hours', '12 hours', '3 months', '6 months', '12 months'], '1 day')
// The original splits each bar's volume into up and down volume from intrabars
// of a lower timeframe (1 minute on intraday charts, 5 minutes on daily, 60
// above), classifying each intrabar by the library's rule: up when it closed
// above its open, down when below; on an unchanged close-vs-open, up or down by
// the close vs the previous close; otherwise the previous intrabar's side.
// There is no intrabar data here, so the split is per chart bar ("Delta from"):
//   Candle direction  that same rule applied to the chart's own bars, which is
//                     what the original computes with "Use custom timeframe" set
//                     to the chart's timeframe;
//   Taker buy volume  the exchange's own split, where the feed has it
//                     (up = taker buy volume, down = the rest);
//   Auto              taker buy volume where the feed has it, else the candle rule.
const deltaFrom = input.select('deltaFrom', 'Delta from', ['Auto', 'Candle direction', 'Taker buy volume'], 'Auto', { legend: false })

// Up volume (≥ 0) and down volume (≤ 0) per bar.
const upVol = new Array(bar_count).fill(null)
const downVol = new Array(bar_count).fill(null)
let isBuy = true
for (let i = 0; i < bar_count; i++) {
  // The library's up/down state carries from bar to bar.
  if (close[i] > open[i]) isBuy = true
  else if (close[i] < open[i]) isBuy = false
  else if (i > 0 && close[i] > close[i - 1]) isBuy = true
  else if (i > 0 && close[i] < close[i - 1]) isBuy = false
  const v = volume[i]
  if (!Number.isFinite(v)) continue
  const b = buyVolume[i]
  if (deltaFrom !== 'Candle direction' && Number.isFinite(b)) {
    upVol[i] = b
    downVol[i] = -(v - b)
  } else if (deltaFrom !== 'Taker buy volume') {
    upVol[i] = isBuy ? v : 0
    downVol[i] = isBuy ? 0 : -v
  }
}
const delta = upVol.map((u, i) => (u === null ? null : u + downVol[i]))
// Periods follow UTC, as the original's do for 24h crypto markets: days start
// 00:00 UTC, weeks Monday 00:00, intraday periods count from midnight.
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
const colors = new Array(bar_count).fill(null)
let period = null
let last = null
for (let i = 0; i < bar_count; i++) {
  const p = periodOf(time[i])
  const anchorChange = p !== period
  period = p
  const open = anchorChange ? 0 : last
  last = open === null || delta[i] === null ? null : open + delta[i]
  if (last === null) continue
  values[i] = last
  colors[i] = last >= open ? '#089981' : '#F23645'
}

hline(0, { name: 'Zero', color: '#787B86' })
plot(values, { name: 'cvd', color: '#089981', colors })
