//@version   4
//@name      Auto Pitchfork
//@short     Auto Pitchfork
//@placement overlay
//@category  Structure

// The standard "Auto pitchfork", which runs its
// ZigZag library, version 7, with a zero deviation threshold (any opposite
// pivot starts a new leg) and pivot legs = depth.
// It skips the newest, still-moving pivot: the fork's points are the three
// before it, P2 (oldest) → P1 → P0 (bar index, price).
// The median runs from a start point through the midpoint of P1–P0 (its bar
// floored, the price nudged half a bar along the median when that floor
// dropped a half):
//   Original         from P2
//   Schiff           from P2's bar at the P1–P2 midpoint price
//   Modified Schiff  from the P1–P2 midpoint (bar floored, likewise nudged)
//   Inside           from P0 back toward the P1–P2 midpoint, re-anchored
// Each level k draws two lines parallel to the median, through the points
// k · half of P1–P0 either side of its midpoint, starting at the first whole
// bar; levels 0.5 and 1 (the tines through P1 and P0) show by default.
// Lines extend right, or both ways with "Extend left". P1–P0 is drawn too,
// plus P2–P1 for the non-Original types and the inside handle for Inside.
// Neighbouring levels aren't filled between: there is no slanted fill here.
const depth = input.int('depth', 'Depth', 10, { min: 2, max: 500 })
const type = input.select('type', 'Type', ['Original', 'Schiff', 'Modified Schiff', 'Inside'], 'Original')
const extendLeft = input.bool('extendLeft', 'Extend left', false)
const medianWidth = input.int('medianWidth', 'Median line width', 1, { min: 1, max: 6, legend: false })
const medianStyle = input.select('medianStyle', 'Median line style', ['Dashed', 'Dotted', 'Solid'], 'Solid', { legend: false })

const LEVELS = [
  ['l025', 0.25, false, '#FFB74D'],
  ['l0382', 0.382, false, '#81C784'],
  ['l05', 0.5, true, '#4CAF50'],
  ['l0618', 0.618, false, '#009688'],
  ['l075', 0.75, false, '#64B5F6'],
  ['l1', 1, true, '#2962FF'],
  ['l15', 1.5, false, '#9C27B0'],
  ['l175', 1.75, false, '#E91E63'],
  ['l2', 2, false, '#E91E63'],
].map(([key, value, on, color]) => ({
  show: input.bool(key, `Level ${value}`, on, { legend: false }),
  value: input.float(key + 'v', `Level ${value} value`, value, { min: 0, step: 0.1, legend: false }),
  color,
}))

const MEDIAN_COLOR = '#F44336'
const dashOf = (style) => (style === 'Dashed' ? 'dashed' : style === 'Dotted' ? 'dotted' : 'solid')
const extend = extendLeft ? 'both' : 'right'

// ---- Zigzag core (shared with autofib) ----
// thr[t]: the reversal threshold in % at confirmation bar t (null = none yet).
// Returns the legs { si, sp, ei, ep, isHigh }; the first is a single point.
function zigzagLegs(thr, depthIn) {
  const len = Math.max(2, Math.floor(depthIn / 2))
  const legs = []
  const isPivotAt = (src, c, isHigh) => {
    const x = src[c]
    for (let j = 1; j <= len; j++) if (isHigh ? src[c + j] > x : src[c + j] < x) return false
    for (let j = 1; j <= len; j++) if (isHigh ? src[c - j] >= x : src[c - j] <= x) return false
    return true
  }
  const found = (isHigh, c, p, th) => {
    const last = legs[legs.length - 1]
    if (!last) {
      legs.push({ si: c, sp: p, ei: c, ep: p, isHigh })
    } else if (last.isHigh === isHigh) {
      if (isHigh ? p > last.ep : p < last.ep) {
        if (legs.length === 1) { last.si = c; last.sp = p }
        last.ei = c
        last.ep = p
      }
    } else if (th !== null && Number.isFinite(th)) {
      const dev = (100 * (p - last.ep)) / Math.abs(last.ep)
      if (isHigh ? dev >= th : dev <= -th) legs.push({ si: last.ei, sp: last.ep, ei: c, ep: p, isHigh })
    }
  }
  for (let t = 2 * len; t < bar_count; t++) {
    const c = t - len
    if (isPivotAt(high, c, true)) found(true, c, high[c], thr[t])
    if (isPivotAt(low, c, false)) found(false, c, low[c], thr[t])
  }
  return legs
}
// ---- end core ----

const legs = zigzagLegs(new Array(bar_count).fill(0), depth)
const n = legs.length

// lastP / prevP = the second-newest leg's end / start, prev2P = the
// third-newest leg's start (a first leg starts where it ends).
if (n > 2) {
  const P0 = { index: legs[n - 2].ei, price: legs[n - 2].ep }
  const P1 = { index: legs[n - 2].si, price: legs[n - 2].sp }
  const P2 = { index: legs[n - 3].si, price: legs[n - 3].sp }
  const avg = (a, b) => (a + b) / 2
  const offsetPrice = (start, end) => ((start.price - end.price) * 0.5) / Math.abs(start.index - end.index - 0.5)

  let start = null
  const end = { index: Math.floor(avg(P1.index, P0.index)), price: avg(P1.price, P0.price) }
  const nudgeEnd = (P0.index - P1.index) % 2 !== 0
  if (type === 'Original') {
    start = { ...P2 }
    end.price += nudgeEnd ? offsetPrice(start, end) : 0
  } else if (type === 'Schiff') {
    start = { index: P2.index, price: avg(P1.price, P2.price) }
    end.price += nudgeEnd ? offsetPrice(start, end) : 0
  } else if (type === 'Modified Schiff') {
    start = { index: Math.floor(avg(P1.index, P2.index)), price: avg(P1.price, P2.price) }
    const offset = offsetPrice(start, end)
    start.price += (P2.index - P1.index) % 2 !== 0 ? offset : 0
    end.price += nudgeEnd ? offset : 0
  } else {
    start = { ...P0 }
    const slopeInside = (avg(P1.price, P2.price) - P0.price) / (avg(P1.index, P2.index) - P0.index)
    start.price = slopeInside * (start.index - avg(P1.index, P0.index)) + end.price
    end.price -= nudgeEnd ? offsetPrice(start, end) : 0
  }
  const slope = (end.price - start.price) / (end.index - start.index)

  const medianStyleOptions = { color: MEDIAN_COLOR, width: medianWidth, dash: dashOf(medianStyle) }
  if (type === 'Inside') line(end.index, end.price, start.index, start.price, { ...medianStyleOptions, extend })
  else line(start.index, start.price, end.index, end.price, { ...medianStyleOptions, extend })
  line(P1.index, P1.price, P0.index, P0.price, medianStyleOptions)
  if (type !== 'Original') line(P2.index, P2.price, P1.index, P1.price, medianStyleOptions)
  if (type === 'Inside') line(Math.round(avg(P1.index, P2.index)), avg(P1.price, P2.price), P0.index, P0.price, medianStyleOptions)

  // Each level: a short segment from the first whole bar at or after the
  // level's point, one bar long, sloped like the median, then extended.
  const iDiff = Math.abs(P1.index - P0.index) / 2
  const pDiff = Math.abs(P1.price - P0.price) / 2
  const iMid = (P1.index + P0.index) / 2
  const pMid = (P1.price + P0.price) / 2
  const slopeUp = P1.price > P0.price
  const levelLine = (di, dp, level, color) => {
    const x = iMid + (slopeUp ? di : -di) * level
    const a = { index: Math.ceil(x), price: pMid - dp * level }
    const b = { index: a.index + 1, price: slope * (a.index + 1 - x) + a.price }
    const frac = x - Math.ceil(x)
    a.price -= frac === 0 ? 0 : ((a.price - b.price) * frac) / (x - b.index)
    line(a.index, a.price, b.index, b.price, { color, extend })
  }
  if (Number.isFinite(slope)) {
    for (const level of LEVELS) {
      if (!level.show) continue
      levelLine(-iDiff, -pDiff, level.value, level.color)
      levelLine(iDiff, pDiff, level.value, level.color)
    }
  }
}
