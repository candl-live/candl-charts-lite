//@version   2
//@name      Pivot Points Standard
//@short     Pivots
//@placement overlay
//@category  Structure

// The standard "Pivot points standard".
// Each pivot period (a day, week, month, …) gets support and resistance
// levels computed from the previous period's high, low and close (and open,
// for some types), drawn from the period's first bar to its end:
//   Traditional  P = (H+L+C)/3, R1 = 2P−L, S1 = 2P−H, R2 = P+(H−L), S2 = P−(H−L),
//                R3 = 2P+(H−2L), S3 = 2P−(2H−L), R4 = 3P+(H−3L), S4 = 3P−(3H−L),
//                R5 = 4P+(H−4L), S5 = 4P−(4H−L)
//   Fibonacci    P ± 0.382, 0.618 and 1 × (H−L)
//   Woodie       P = (H+L+2·O)/4 with O this period's open; R1 = 2P−L, S1 = 2P−H,
//                R2/S2 = P ± (H−L), R3 = H+2(P−L), S3 = L−2(H−P), R4/S4 = R3/S3 ± (H−L)
//   Classic      P = (H+L+C)/3, R1 = 2P−L, S1 = 2P−H, R2/S2..R4/S4 = P ± 1, 2, 3 × (H−L)
//   DM           X = 2H+L+C (C > O), H+2L+C (C < O) or H+L+2C; P = X/4, R1 = X/2−L, S1 = X/2−H
//   Camarilla    P = (H+L+C)/3, R/S n = C ± 1.1·(H−L)/12, /6, /4, /2 for n = 1..4,
//                R5 = R4 + 1.168(R4−R3), S5 = S4 − 1.168(S3−S4)
// The original takes each period from the symbol's own higher-timeframe bars
// (request.security). Here the periods are built from the chart's candles,
// in UTC, as the VWAP anchors are: a day starts at 00:00 UTC, a week on
// Monday, not at the exchange session's start. "Auto" picks the period as
// The original does: a day on charts of 15 minutes or less, a week on other
// intraday charts, a month on daily charts and a year above that.
// With "Use daily-based values" on (the original's default) a period's levels
// come from the whole previous period; the chart's first period is usually
// only partly loaded, so it gets no successor levels. With it off, the
// levels come from the chart's own bars, as the original's then do.
// The last candle is treated as still open, so the next period's levels are
// not drawn ahead of time (the original only does that once a period's last
// bar has closed).
const pivotType = input.select('type', 'Type', ['Traditional', 'Fibonacci', 'Woodie', 'Classic', 'DM', 'Camarilla'], 'Traditional')
const anchor = input.select('timeframe', 'Pivots timeframe', ['Auto', 'Daily', 'Weekly', 'Monthly', 'Quarterly', 'Yearly', 'Biyearly', 'Triyearly', 'Quinquennially', 'Decennially'], 'Auto')
const maxPivots = input.int('pivotsBack', 'Number of pivots back', 15, { min: 1, max: 200, legend: false })
const dailyBased = input.bool('dailyBased', 'Use daily-based values', true, { legend: false })
const showLabels = input.bool('showLabels', 'Show labels', true, { legend: false })
const showPrices = input.bool('showPrices', 'Show prices', true, { legend: false })
const labelsPosition = input.select('labelsPosition', 'Labels position', ['Left', 'Right'], 'Left', { legend: false })
const lineWidth = input.int('lineWidth', 'Line width', 1, { min: 1, max: 100, legend: false })
// In ta.pivot_point_levels' order: P, R1, S1, R2, S2, … R5, S5.
const LEVELS = ['P', 'R1', 'S1', 'R2', 'S2', 'R3', 'S3', 'R4', 'S4', 'R5', 'S5']
const shown = LEVELS.map((name) => input.bool(`show${name}`, name, true, { legend: false }))

const COLOR = '#fb8c00'
const DAY = 86400000

let barMs = Infinity
for (let i = 1; i < Math.min(bar_count, 200); i++) {
  const gap = time[i] - time[i - 1]
  if (gap > 0 && gap < barMs) barMs = gap
}
if (!Number.isFinite(barMs)) barMs = DAY

// The Auto rule: timeframe.multiplier is in seconds on seconds charts and in
// minutes on other intraday charts.
const autoPeriod = () => {
  if (barMs < DAY) return (barMs < 60000 ? barMs / 1000 : barMs / 60000) <= 15 ? 'Daily' : 'Weekly'
  return barMs < 7 * DAY ? 'Monthly' : 'Yearly'
}
const period = anchor === 'Auto' ? autoPeriod() : anchor
const years = { Biyearly: 2, Triyearly: 3, Quinquennially: 5, Decennially: 10 }[period] ?? 1
const unit = period === 'Daily' || period === 'Weekly' || period === 'Monthly' || period === 'Quarterly' ? period : 'Yearly'
// timeframe.in_seconds() of the pivot timeframe: where the newest levels end.
const SECONDS = { Daily: 86400, Weekly: 604800, Monthly: 2628003, Quarterly: 7884009, Yearly: 31536036 }
const periodMs = SECONDS[unit] * 1000 * years

// The UTC period a time falls in, and when that period starts.
const periodOf = (t) => {
  const d = new Date(t)
  const year = d.getUTCFullYear()
  const month = d.getUTCMonth()
  switch (unit) {
    case 'Daily': return Math.floor(t / DAY)
    case 'Weekly': return Math.floor((Math.floor(t / DAY) + 3) / 7) // 1970-01-01 was a Thursday; weeks start Monday
    case 'Monthly': return year * 12 + month
    case 'Quarterly': return year * 4 + Math.floor(month / 3)
    default: return Math.floor(year / years)
  }
}
const periodStart = (key) => {
  switch (unit) {
    case 'Daily': return key * DAY
    case 'Weekly': return (key * 7 - 3) * DAY
    case 'Monthly': return Date.UTC(Math.floor(key / 12), key % 12, 1)
    case 'Quarterly': return Date.UTC(Math.floor(key / 4), (key % 4) * 3, 1)
    default: return Date.UTC(key * years, 0, 1)
  }
}

// ta.pivot_point_levels(): the 11 levels from the previous period (prev)
// and, for Woodie, this period's open.
function levelsOf(prev, open) {
  const { o, h, l, c } = prev
  const r = h - l
  const out = new Array(11).fill(null)
  if (pivotType === 'Traditional') {
    const p = (h + l + c) / 3
    out.splice(0, 11, p, p * 2 - l, p * 2 - h, p + r, p - r, p * 2 + (h - 2 * l), p * 2 - (2 * h - l),
      p * 3 + (h - 3 * l), p * 3 - (3 * h - l), p * 4 + (h - 4 * l), p * 4 - (4 * h - l))
  } else if (pivotType === 'Fibonacci') {
    const p = (h + l + c) / 3
    out.splice(0, 7, p, p + 0.382 * r, p - 0.382 * r, p + 0.618 * r, p - 0.618 * r, p + r, p - r)
  } else if (pivotType === 'Woodie') {
    const p = (h + l + 2 * open) / 4
    const r3 = h + 2 * (p - l)
    const s3 = l - 2 * (h - p)
    out.splice(0, 9, p, 2 * p - l, 2 * p - h, p + r, p - r, r3, s3, r3 + r, s3 - r)
  } else if (pivotType === 'Classic') {
    const p = (h + l + c) / 3
    out.splice(0, 9, p, 2 * p - l, 2 * p - h, p + r, p - r, p + 2 * r, p - 2 * r, p + 3 * r, p - 3 * r)
  } else if (pivotType === 'DM') {
    const x = c < o ? h + 2 * l + c : c > o ? 2 * h + l + c : h + l + 2 * c
    out.splice(0, 3, x / 4, x / 2 - l, x / 2 - h)
  } else {
    const p = (h + l + c) / 3
    const k = 1.1 * r
    const r3 = c + k / 4
    const s3 = c - k / 4
    const r4 = c + k / 2
    const s4 = c - k / 2
    out.splice(0, 11, p, c + k / 12, c - k / 12, c + k / 6, c - k / 6, r3, s3, r4, s4, r4 + 1.168 * (r4 - r3), s4 - 1.168 * (s3 - s4))
  }
  return out
}

// The periods the chart covers: first bar, open, high, low, close.
const periods = []
for (let i = 0; i < bar_count; i++) {
  const key = periodOf(time[i])
  let cur = periods[periods.length - 1]
  if (!cur || cur.key !== key) {
    cur = { key, first: i, o: open[i], h: high[i], l: low[i], c: close[i] }
    periods.push(cur)
  } else {
    cur.h = Math.max(cur.h, high[i])
    cur.l = Math.min(cur.l, low[i])
    cur.c = close[i]
  }
}

// One row of levels for every period after the first. With daily-based
// values, a period that started before the chart's first candle is
// incomplete, so it gives no levels.
const firstComplete = periods.length > 0 && time[0] === periodStart(periods[0].key)
const rows = []
for (let k = 1; k < periods.length; k++) {
  if (k === 1 && dailyBased && !firstComplete) continue
  rows.push({ first: periods[k].first, end: k + 1 < periods.length ? periods[k + 1].first : null, levels: levelsOf(periods[k - 1], periods[k].o) })
}

// Where the newest levels end: the period's nominal length after its first
// bar, or the last bar once the chart has run past that.
const last = bar_count - 1
const endIndex = (startIndex) => {
  const endTime = time[startIndex] + periodMs
  if (endTime <= time[last]) return last
  return last + Math.round((endTime - time[last]) / barMs)
}

function fmt(p) {
  const a = Math.abs(p)
  const d = a === 0 ? 2 : Math.max(2, Math.min(8, 3 - Math.floor(Math.log10(a))))
  return p.toFixed(d)
}

// The original keeps 500 lines and labels; the runtime keeps 2000 lines and
// 1000 labels, so the rows drawn stop short of the caps.
const perRow = LEVELS.filter((_, k) => shown[k]).length || 1
const capRows = Math.floor(((showLabels || showPrices) ? 1000 : 2000) / perRow)
for (const row of rows.slice(-Math.min(maxPivots, capRows))) {
  const i1 = row.first
  const i2 = row.end ?? endIndex(row.first)
  row.levels.forEach((level, k) => {
    if (level === null || !Number.isFinite(level) || !shown[k]) return
    line(i1, level, i2, level, { color: COLOR, width: lineWidth })
    const text = (showLabels ? `${LEVELS[k]} ` : '') + (showPrices ? `(${fmt(level)})` : '')
    if (!text.trim()) return
    if (labelsPosition === 'Left') label(i1, level, text.trim(), { anchor: 'left', color: 'rgba(0,0,0,0)', textColor: COLOR })
    else label(i2, level, text.trim(), { anchor: 'right', color: 'rgba(0,0,0,0)', textColor: COLOR })
  })
}
