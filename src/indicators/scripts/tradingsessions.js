//@version   5
//@name      Trading Sessions
//@short     Sessions
//@placement overlay
//@category  Structure

// The standard "Trading sessions". For each of
// the Tokyo, London and New York sessions it draws, per session:
//   a box from the session's first to its last bar, low to high;
//   dashed lines at the session's open and at its latest close, with the
//   area between them filled;
//   a dotted line at the average close of the session's bars;
//   a label under the box with the range in ticks, the average and the name.
// A bar belongs to a session when its open time falls inside the session's
// hours in the session's time zone. A session starts on its first bar, or
// again on a new UTC day, and ends with the
// first bar outside its hours. Intraday charts only.
// Time zones: Asia/Tokyo is UTC+9; Europe/London adds an hour from the last
// Sunday of March to the last Sunday of October (01:00 UTC); America/New_York
// is UTC−5, UTC−4 from the second Sunday of March to the first Sunday of
// November (02:00 local), the post-2007 US rule for every year.
// The range is counted in the symbol's ticks, whose size a script can't see:
// it is estimated from the decimals the prices are written with (see below).
// Boxes are capped at 500, shared with the open–close fills, so the newest
// 250 sessions are drawn.
const showNames = input.bool('showNames', 'Show session names', true)
const showOC = input.bool('showOC', 'Draw session open and close lines', true)
const showRange = input.bool('showRange', 'Show tick range for each session', true)
const showAverage = input.bool('showAverage', 'Show average price per session', true)
const showTokyo = input.bool('tokyo', 'First session: Tokyo', true, { legend: false })
const tokyoStart = input.int('tokyoStart', 'Tokyo start (HHMM)', 900, { min: 0, max: 2359, legend: false })
const tokyoEnd = input.int('tokyoEnd', 'Tokyo end (HHMM)', 1500, { min: 0, max: 2359, legend: false })
const showLondon = input.bool('london', 'Second session: London', true, { legend: false })
const londonStart = input.int('londonStart', 'London start (HHMM)', 830, { min: 0, max: 2359, legend: false })
const londonEnd = input.int('londonEnd', 'London end (HHMM)', 1630, { min: 0, max: 2359, legend: false })
const showNewYork = input.bool('newYork', 'Third session: New York', true, { legend: false })
const newYorkStart = input.int('newYorkStart', 'New York start (HHMM)', 930, { min: 0, max: 2359, legend: false })
const newYorkEnd = input.int('newYorkEnd', 'New York end (HHMM)', 1600, { min: 0, max: 2359, legend: false })

const HOUR = 3600000
const DAY = 86400000
const MAX_SESSIONS = 250
const MAX_LINES = 500

// The day (UTC ms at 00:00) of the n-th Sunday of a month; n = -1 is the last.
function sunday(year, month, n) {
  if (n > 0) {
    const first = Date.UTC(year, month, 1)
    const dow = new Date(first).getUTCDay()
    return first + (((7 - dow) % 7) + 7 * (n - 1)) * DAY
  }
  const last = Date.UTC(year, month + 1, 0)
  return last - new Date(last).getUTCDay() * DAY
}
const dstCache = new Map()
function dstRange(zone, year) {
  const key = zone + year
  if (!dstCache.has(key)) {
    dstCache.set(key, zone === 'london'
      ? [sunday(year, 2, -1) + HOUR, sunday(year, 9, -1) + HOUR]
      : [sunday(year, 2, 2) + 7 * HOUR, sunday(year, 10, 1) + 6 * HOUR])
  }
  return dstCache.get(key)
}
// UTC offset of the zone at instant t, in ms.
function offset(zone, t) {
  if (zone === 'tokyo') return 9 * HOUR
  const [from, to] = dstRange(zone, new Date(t).getUTCFullYear())
  const dst = t >= from && t < to
  return zone === 'london' ? (dst ? HOUR : 0) : (dst ? -4 * HOUR : -5 * HOUR)
}
const minutes = (hhmm) => Math.floor(hhmm / 100) * 60 + (hhmm % 100)

// The original's input colours: the box and fill at 85% transparency, lines and text opaque.
const SESSIONS = [
  { zone: 'tokyo', name: 'Tokyo', start: minutes(tokyoStart), end: minutes(tokyoEnd), color: '#2962FF', on: showTokyo },
  { zone: 'london', name: 'London', start: minutes(londonStart), end: minutes(londonEnd), color: '#FF9800', on: showLondon },
  { zone: 'newYork', name: 'New York', start: minutes(newYorkStart), end: minutes(newYorkEnd), color: '#089981', on: showNewYork },
].filter((s) => s.on)

const inSession = (s, t) => {
  const local = t + offset(s.zone, t)
  const minute = (local - Math.floor(local / DAY) * DAY) / 60000
  // A session whose end is before its start runs over midnight.
  return s.start <= s.end ? minute >= s.start && minute < s.end : minute >= s.start || minute < s.end
}

let step = Infinity
for (let i = 1; i < Math.min(bar_count, 200); i++) {
  const d = time[i] - time[i - 1]
  if (d > 0 && d < step) step = d
}

// syminfo.mintick, estimated: the fewest decimals (up to 8) that write nearly
// every recent price exactly (a few off the step don't count). More decimals
// than a price of this size is quoted in (three for 206, five for 1.12) means
// the prices have no step, as a vendor's averaged ones: those, and
// prices with no step at all, get two decimals, more for small prices, as
// elsewhere.
const needed = []
for (let i = Math.max(0, bar_count - 500); i < bar_count; i++) {
  for (const p of [open[i], high[i], low[i], close[i]]) {
    if (!Number.isFinite(p)) continue
    let d = 0
    // The tolerance grows with the scaled number: a float holds about 15 figures.
    while (d <= 8 && Math.abs(Math.round(p * 10 ** d) - p * 10 ** d) > Math.max(1e-6, Math.abs(p * 10 ** d) * 1e-12)) d++
    needed.push(d)
  }
}
needed.sort((a, b) => a - b)
let decimals = needed.length ? needed[Math.min(needed.length - 1, Math.floor(needed.length * 0.95))] : 9
const last = Math.abs(close[bar_count - 1])
const most = Number.isFinite(last) && last > 0 ? Math.max(2, Math.min(8, 5 - Math.floor(Math.log10(last)))) : 8
if (decimals > most) {
  decimals = !Number.isFinite(last) || last === 0 ? 2 : Math.max(2, Math.min(8, 3 - Math.floor(Math.log10(last))))
}
const mintick = 10 ** -decimals
const fmt = (p) => p.toFixed(decimals)

const found = [] // in creation order
if (step < DAY) {
  const active = SESSIONS.map(() => null)
  for (let i = 0; i < bar_count; i++) {
    const newDay = i > 0 && Math.floor(time[i] / DAY) !== Math.floor(time[i - 1] / DAY)
    SESSIONS.forEach((s, k) => {
      if (!inSession(s, time[i])) {
        active[k] = null
        return
      }
      const cur = active[k]
      if (cur === null || newDay) {
        const next = { s, i1: i, i2: i, hi: high[i], lo: low[i], open: open[i], close: close[i], sum: close[i], count: 1 }
        active[k] = next
        found.push(next)
      } else {
        cur.i2 = i
        cur.hi = Math.max(cur.hi, high[i])
        cur.lo = Math.min(cur.lo, low[i])
        cur.close = close[i]
        cur.sum += close[i]
        cur.count += 1
      }
    })
  }
}

const recent = found.slice(-MAX_SESSIONS)
const lines = []
for (const f of recent) {
  const color = f.s.color
  box(f.i1, f.hi, f.i2, f.lo, { fill: color, fillOpacity: 0.15 })
  if (showOC) {
    lines.push([f.i1, f.open, f.i2, f.open, { color, dash: 'dashed' }])
    lines.push([f.i1, f.close, f.i2, f.close, { color, dash: 'dashed' }])
  }
  if (showAverage) lines.push([f.i1, f.sum / f.count, f.i2, f.sum / f.count, { color, dash: 'dotted', width: 2 }])
  const rows = []
  if (showRange) rows.push('Range: ' + fmt((f.hi - f.lo) / mintick)) // the tick count, written like a price
  if (showAverage) rows.push('Avg: ' + fmt(f.sum / f.count))
  if (showNames) rows.push(f.s.name)
  if (rows.length) label(f.i1, f.lo, rows.join('\n'), { anchor: 'below', color: 'rgba(0,0,0,0)', textColor: color })
}
// The open–close fills: a flat band between the two lines.
// Boxes are capped at 500, shared with the session boxes.
if (showOC) {
  for (const f of recent) box(f.i1, f.open, f.i2, f.close, { fill: f.s.color, fillOpacity: 0.15 })
}
for (const [i1, p1, i2, p2, options] of lines.slice(-MAX_LINES)) line(i1, p1, i2, p2, options)
