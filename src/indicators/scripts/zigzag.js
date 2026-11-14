//@version   4
//@name      Zig Zag
//@short     ZZ
//@placement overlay
//@category  Structure

// The standard "Zigzag", which runs its ZigZag
// library, version 9.
// Pivots: with len = max(2, floor(depth / 2)), bar c is a pivot high when none
// of the len newer bars is higher (equal is fine) and all len older bars are
// strictly lower; lows mirror it. Pivots are checked as they confirm (bar
// c + len), highs before lows. A pivot in the same direction as the last one
// moves the last pivot if it is more extreme; an opposite pivot starts a new
// leg when it is at least `deviation` % away from the last pivot
// (100·(p − last)/|last|). The very first pivot is a leg of its own (from and
// to itself), so it gets a label too. Each label shows the price, the change
// over the leg and the leg's volume: the bars after the previous pivot up to
// this one (the first pivot counts every bar up to itself).
// "Calculate projected pivots" (on the last bar, when no pivot confirmed on
// it): if price has already gone past the last pivot (a higher high after a
// high pivot, a lower low after a low one), that pivot is dropped; then the
// library looks for the next pivot that isn't confirmed yet, the most extreme
// bar since the last pivot that clears the deviation and has `len` weaker bars
// before it, and draws a dashed leg to it. A dropped pivot comes back when a
// projection from it lands later than the other projection.
// Only the most recent 500 legs are drawn.
const deviation = input.float('deviation', 'Price deviation for reversals (%)', 5, { min: 0.00001, max: 100, step: 0.5 })
const depth = input.int('depth', 'Pivot legs', 10, { min: 2, max: 500 })
// The key predates the library's switch from "Extend to last bar" to projections; both draw the provisional last leg.
const project = input.bool('extendLast', 'Calculate projected pivots', true, { legend: false })
const showPrice = input.bool('showPrice', 'Display reversal price', true, { legend: false })
const showVolume = input.bool('showVolume', 'Display cumulative volume', true, { legend: false })
const showChange = input.bool('showChange', 'Display reversal price change', true, { legend: false })
const changeMode = input.select('changeMode', 'Price change', ['Absolute', 'Percent'], 'Absolute', { legend: false })

const MAX_LEGS = 500
const COLOR = '#2962FF'
const len = Math.max(2, Math.floor(depth / 2))

// Volume summed from the first bar: the library's ta.cum(volume).
const cumVol = new Array(bar_count)
let runningVol = 0
for (let i = 0; i < bar_count; i++) {
  if (Number.isFinite(volume[i])) runningVol += volume[i]
  cumVol[i] = runningVol
}
const volBetween = (from, to) => cumVol[to] - cumVol[from] // bars from + 1 … to

const pivotAt = (src, c, isHigh) => {
  const x = src[c]
  for (let j = 1; j <= len; j++) if (isHigh ? src[c + j] > x : src[c + j] < x) return false
  for (let j = 1; j <= len; j++) if (isHigh ? src[c - j] >= x : src[c - j] <= x) return false
  return true
}

// Legs: { si, sp: start, ei, ep: end, isHigh (of the end), projected }.
const legs = []
let newHigh = false
let newLow = false
const found = (isHigh, c, p) => {
  const last = legs[legs.length - 1]
  if (!last) {
    legs.push({ si: c, sp: p, ei: c, ep: p, isHigh })
    return true
  }
  if (last.isHigh === isHigh) {
    if (!(isHigh ? p > last.ep : p < last.ep)) return false
    if (legs.length === 1) { last.si = c; last.sp = p }
    last.ei = c
    last.ep = p
    return true
  }
  const dev = (100 * (p - last.ep)) / Math.abs(last.ep)
  if (isHigh ? dev >= deviation : dev <= -deviation) {
    legs.push({ si: last.ei, sp: last.ep, ei: c, ep: p, isHigh })
    return true
  }
  return false
}
for (let t = 2 * len; t < bar_count; t++) {
  const c = t - len
  newHigh = pivotAt(high, c, true) && found(true, c, high[c])
  newLow = pivotAt(low, c, false) && found(false, c, low[c])
}

// The library's findProjectionPivot. Its arrays run newest first, so array
// index k is bar (last − k); the odd `i === ind` skip compares a bar index with
// an array index, exactly as the library does.
function projectionPivot(isHigh, fromIndex, fromPrice) {
  const lastBar = bar_count - 1
  const src = isHigh ? high : low
  const n = bar_count
  const at = (k) => src[lastBar - k]
  const devFrom = (price) => (100 * (price - fromPrice)) / Math.abs(fromPrice)
  const dir = isHigh ? 1 : -1
  let extreme = isHigh ? -Infinity : Infinity
  let ind = -1
  for (let k = 0; k < lastBar - fromIndex; k++) {
    const v = at(k)
    if (isHigh ? v > extreme : v < extreme) { extreme = v; ind = k }
  }
  if (ind < 0) return null
  let valid = ind + len < n && dir * devFrom(extreme) >= deviation
  if (valid) {
    for (let i = 1; i <= len; i++) {
      const v = at(ind + i)
      if (isHigh ? v >= extreme : v <= extreme) { valid = false; break }
    }
  }
  if (valid) return { i: lastBar - ind, p: extreme }
  let result = null
  for (let i = lastBar; i >= fromIndex + 1; i--) {
    if (i === ind) continue
    const k = lastBar - i
    if (k < 0 || k >= n || k + len >= n) continue
    const candidate = at(k)
    if (dir * devFrom(candidate) < deviation) continue
    let ok = true
    for (let j = 1; j <= Math.min(len, k) && ok; j++) {
      const v = at(k - j)
      if (isHigh ? v > candidate : v < candidate) ok = false
    }
    for (let j = 1; j <= len && ok; j++) {
      const v = at(k + j)
      if (isHigh ? v >= candidate : v <= candidate) ok = false
    }
    if (!ok) continue
    if (result === null || (isHigh ? result.p < candidate : result.p > candidate)) {
      result = { i, p: candidate }
      if (candidate === extreme) break
    }
  }
  return result
}

if (project && bar_count > 0 && !(newHigh || newLow) && legs.length > 0) {
  const lastBar = bar_count - 1
  let last = legs[legs.length - 1]
  let removed = null
  // Price already beyond the last pivot: it can't stand.
  let extreme = last.isHigh ? -Infinity : Infinity
  for (let i = last.ei + 1; i <= lastBar; i++) extreme = last.isHigh ? Math.max(extreme, high[i]) : Math.min(extreme, low[i])
  if (last.isHigh ? extreme > last.ep : extreme < last.ep) {
    removed = legs.pop()
    last = legs[legs.length - 1]
  }
  if (last) {
    const nextIsHigh = !last.isHigh
    const point = projectionPivot(nextIsHigh, last.ei, last.ep)
    let projection = null
    if (point) {
      projection = { si: last.ei, sp: last.ep, ei: point.i, ep: point.p, isHigh: nextIsHigh, projected: true }
      legs.push(projection)
    }
    if (removed) {
      const checkHigh = !removed.isHigh
      let back = projectionPivot(checkHigh, removed.ei, removed.ep)
      if (back && point && point.i < back.i) back = null
      if (back) {
        if (projection) legs.pop()
        legs.push(removed)
        legs.push({ si: removed.ei, sp: removed.ep, ei: back.i, ep: back.p, isHigh: checkHigh, projected: true })
      }
    }
  }
}

// Decimals for a price: two, more for small prices (the script can't see the tick size).
function decimals(p) {
  const a = Math.abs(p)
  return a === 0 ? 2 : Math.max(2, Math.min(8, 3 - Math.floor(Math.log10(a))))
}
function fmtVolume(v) {
  if (v >= 1e9) return (v / 1e9).toFixed(2) + 'B'
  if (v >= 1e6) return (v / 1e6).toFixed(2) + 'M'
  if (v >= 1e3) return (v / 1e3).toFixed(2) + 'K'
  return v.toFixed(0)
}

const shown = legs.slice(-MAX_LEGS)
for (const leg of shown) {
  line(leg.si, leg.sp, leg.ei, leg.ep, { color: COLOR, width: 2, ...(leg.projected ? { dash: 'dashed' } : {}) })
}
const first = legs.length - shown.length
shown.forEach((leg, k) => {
  // The first pivot's leg starts at the chart's first bar for volume purposes.
  const vol = first + k === 0 ? cumVol[leg.ei] : volBetween(leg.si, leg.ei)
  let text = ''
  if (showPrice) text += leg.ep.toFixed(decimals(leg.ep)) + ' '
  if (showChange) {
    const diff = leg.ep - leg.sp
    text += changeMode === 'Percent'
      ? '(' + (diff > 0 ? '+' : '') + ((100 * diff) / leg.sp).toFixed(2) + '%) '
      : '(' + (diff > 0 ? '+' : '') + diff.toFixed(decimals(leg.ep)) + ') '
  }
  if (showVolume) text += '\n' + fmtVolume(vol)
  if (text) label(leg.ei, leg.ep, text, { anchor: leg.isHigh ? 'above' : 'below', color: 'rgba(0,0,0,0)', textColor: leg.isHigh ? '#4CAF50' : '#F23645' })
})
