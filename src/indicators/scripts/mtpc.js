//@version   2
//@name      Multi-Time Period Charts
//@short     MTPC
//@placement overlay
//@category  Structure

// The standard "Multi-time period charts".
// Draws each higher-timeframe bar (a day, week, month, …) as a box behind
// the chart's own bars, from the period's first bar to its last: its
// high–low range by default, or its open–close range, both (OHLC), or its
// true range (extended to the previous period's close). Up periods are
// teal, down periods red. The current period's box grows with the last bar.
// The periods are built from the chart's own candles in UTC (a week starts
// on Monday), as the original does with "Use daily-based values" off, its
// default. As in the original, the period the chart starts in has no box,
// since it starts before the first bar loaded. Heikin Ashi values are
// computed from those periods. The original's "Use daily-based values" reads
// the symbol's own higher-timeframe bars, which charts here don't have.
const autoTF = input.bool('autoTimeframe', 'Auto-timeframe', true)
const tfInput = input.select('timeframe', 'Timeframe', ['1 hour', '2 hours', '4 hours', '1 day', '1 week', '1 month', '3 months', '12 months'], '1 month')
const calcType = input.select('calculation', 'Calculation', ['High/Low Range', 'Open/Close Range', 'OHLC', 'True Range'], 'High/Low Range')
const useHA = input.bool('heikinAshi', 'Display Heikin Ashi values', false)

const UP = '#009688'
const DOWN = '#F44336'
// The bodies are the border colours at 70% transparency.
const BODY_OPACITY = 0.3
const MAX_BOXES = 500
const HOUR = 3600000
const DAY = 24 * HOUR

let barMs = Infinity
for (let i = 1; i < Math.min(bar_count, 200); i++) {
  const gap = time[i] - time[i - 1]
  if (gap > 0 && gap < barMs) barMs = gap
}

// Auto: 2 hours on seconds charts, then a day, a week, a month, a quarter
// or a year as the chart's bars get longer (timeframe.in_seconds() limits).
const autoTimeframe = () => {
  if (barMs < 60000) return '2 hours'
  if (barMs < DAY) return '1 day'
  if (barMs < 7 * DAY) return '1 week'
  if (barMs < 2628003000) return '1 month'
  if (barMs < 7884009000) return '3 months'
  return '12 months'
}
const tf = autoTF ? autoTimeframe() : tfInput

// timeframe.change(tf): the UTC period a time falls in.
const periodOf = (t) => {
  const d = new Date(t)
  switch (tf) {
    case '1 hour': return Math.floor(t / HOUR)
    case '2 hours': return Math.floor(t / (2 * HOUR))
    case '4 hours': return Math.floor(t / (4 * HOUR))
    case '1 day': return Math.floor(t / DAY)
    case '1 week': return Math.floor((Math.floor(t / DAY) + 3) / 7) // 1970-01-01 was a Thursday; weeks start Monday
    case '1 month': return d.getUTCFullYear() * 12 + d.getUTCMonth()
    case '3 months': return d.getUTCFullYear() * 4 + Math.floor(d.getUTCMonth() / 3)
    default: return d.getUTCFullYear()
  }
}

// The periods after the first: first and last bar, OHLC, the close before
// the period, and (for Heikin Ashi) the previous period's HA open and close.
const periods = []
let cur = null
let prevHaO = null
let prevHaC = null
for (let i = 1; i < bar_count; i++) {
  if (periodOf(time[i]) !== periodOf(time[i - 1])) {
    if (cur && useHA) {
      prevHaO = cur.haO
      prevHaC = cur.haC
    }
    cur = { first: i, last: i, o: open[i], h: high[i], l: low[i], c: close[i], prevC: close[i - 1], prevHaO, prevHaC }
    periods.push(cur)
  } else if (cur) {
    cur.last = i
    cur.h = Math.max(cur.h, high[i])
    cur.l = Math.min(cur.l, low[i])
    cur.c = close[i]
  }
  if (cur && useHA) {
    // The original's haFrom(): HA close is the period's OHLC average, HA open the
    // midpoint of the previous period's HA open and close.
    cur.haC = (cur.o + cur.h + cur.l + cur.c) / 4
    cur.haO = cur.prevHaO === null || cur.prevHaC === null ? (cur.o + cur.c) / 2 : (cur.prevHaO + cur.prevHaC) / 2
  }
}

const boxes = []
periods.forEach((p, k) => {
  const isLast = k === periods.length - 1
  // A period that starts on the last bar isn't drawn yet.
  if (isLast && p.first === bar_count - 1) return
  const bar = useHA
    ? { o: p.haO, h: Math.max(p.h, p.haO, p.haC), l: Math.min(p.l, p.haO, p.haC), c: p.haC, prevC: p.prevHaC }
    : p
  const color = bar.c - bar.o < 0 ? DOWN : UP
  let top = bar.h
  let bottom = bar.l
  if (calcType === 'Open/Close Range') {
    top = bar.c
    bottom = bar.o
  } else if (calcType === 'True Range') {
    if (bar.prevC === null) return
    top = Math.max(bar.h, bar.prevC)
    bottom = Math.min(bar.l, bar.prevC)
  }
  boxes.push([p.first, top, p.last, bottom, color])
  if (calcType === 'OHLC') boxes.push([p.first, bar.o, p.last, bar.c, color])
})

for (const [i1, p1, i2, p2, color] of boxes.slice(-MAX_BOXES)) {
  box(i1, p1, i2, p2, { border: color, fill: color, fillOpacity: BODY_OPACITY })
}
