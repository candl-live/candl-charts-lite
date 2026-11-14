//@version   2
//@name      Ghost Pivots
//@short     Ghost Pivots
//@placement overlay
//@category  Structure

// Ghost pivots.
// On every bar it marks the pivot (hlc3 = (high + low + close) / 3) of the
// whole 4-hour, day, week and month that bar belongs to. The original reads
// those from the symbol's higher-timeframe bars with lookahead, so on past
// bars each mark is the finished period's pivot, and in the current period
// it's the pivot so far. Here the periods are built from the chart's own
// candles, in UTC (weeks start on Monday). A period that started before the
// chart's first candle is incomplete, so it gets no mark, and a period
// shorter than the chart's bars has none either.
// The original draws each mark as a character (8, d, w, m); here they're dots.
// As in the original's script, the 4-hour mark follows the "Show Next Day
// (8 HR) Pivot" switch, and "Show Next 4 HR Pivot" changes nothing.
const show4h = input.bool('show4h', 'Show Next 4 HR Pivot', true)
const showDay = input.bool('showDay', 'Show Next Day (8 HR) Pivot', true)
const showWeek = input.bool('showWeek', 'Show Next Week Pivot', true)
const showMonth = input.bool('showMonth', 'Show Next Month Pivot', true)
void show4h

const HOUR = 3600000
const DAY = 24 * HOUR

let barMs = Infinity
for (let i = 1; i < Math.min(bar_count, 200); i++) {
  const gap = time[i] - time[i - 1]
  if (gap > 0 && gap < barMs) barMs = gap
}

// Each period: its key for a time, and when that period starts.
const PERIODS = {
  '4h': { ms: 4 * HOUR, key: (t) => Math.floor(t / (4 * HOUR)), start: (k) => k * 4 * HOUR },
  day: { ms: DAY, key: (t) => Math.floor(t / DAY), start: (k) => k * DAY },
  // 1970-01-01 was a Thursday; weeks start Monday.
  week: { ms: 7 * DAY, key: (t) => Math.floor((Math.floor(t / DAY) + 3) / 7), start: (k) => (k * 7 - 3) * DAY },
  month: {
    ms: 28 * DAY,
    key: (t) => { const d = new Date(t); return d.getUTCFullYear() * 12 + d.getUTCMonth() },
    start: (k) => Date.UTC(Math.floor(k / 12), k % 12, 1),
  },
}

/** hlc3 of the whole period each bar falls in. */
function periodPivot({ ms, key, start }) {
  const out = new Array(bar_count).fill(null)
  if (bar_count === 0 || barMs > ms) return out
  let from = 0
  while (from < bar_count) {
    const k = key(time[from])
    let to = from
    let hi = high[from]
    let lo = low[from]
    while (to + 1 < bar_count && key(time[to + 1]) === k) {
      to++
      hi = Math.max(hi, high[to])
      lo = Math.min(lo, low[to])
    }
    const complete = from > 0 || time[0] === start(k)
    if (complete) for (let i = from; i <= to; i++) out[i] = (hi + lo + close[to]) / 3
    from = to + 1
  }
  return out
}

plot(close, { name: 'close price', color: '#00BCD4' })
plot(showDay ? periodPivot(PERIODS['4h']) : new Array(bar_count).fill(null), { name: '4h pivot', color: '#00BCD4', style: 'circles' })
plot(showDay ? periodPivot(PERIODS.day) : new Array(bar_count).fill(null), { name: 'day pivot', color: '#2962FF', style: 'circles' })
plot(showWeek ? periodPivot(PERIODS.week) : new Array(bar_count).fill(null), { name: 'week pivot', color: '#673AB7', style: 'circles' })
plot(showMonth ? periodPivot(PERIODS.month) : new Array(bar_count).fill(null), { name: 'month pivot', color: '#E91E63', style: 'circles' })
