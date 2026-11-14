//@version   4
//@name      Auto Fib Retracement
//@short     Auto Fib
//@placement overlay
//@category  Structure

// The standard "Auto fib retracement", which runs
// its ZigZag library, version 7, without drawing it.
// Pivots: with len = max(2, floor(depth / 2)), bar c is a pivot high when none
// of the len newer bars is higher and all len older bars are strictly lower
// (lows mirror it), checked as they confirm at bar c + len, highs first. A
// same-direction pivot moves the last one if more extreme; an opposite one
// needs a move of at least ATR(10) / close · 100 · deviation % (taken at the
// confirmation bar) from the last pivot.
// The last leg sets the levels: level price = end + (start − end) · ratio, so
// 0 sits at the latest pivot and 1 at the one before ("Reverse" swaps them).
// Each level runs from the leg's start to its end bar, extended right by
// default, with its label at the start (or at the right edge) and a fill
// between it and the previous shown level in the level's colour.
// A line fill would follow the extended lines; boxes can't be extended, so the
// fill runs 500 bars past the last bar instead (and as far left when
// extending left).
const devMult = input.float('deviation', 'Deviation', 3, { min: 0, max: 100, step: 0.1 })
const depth = input.int('depth', 'Depth', 10, { min: 2, max: 500 })
const reverse = input.bool('reverse', 'Reverse', false, { legend: false })
const extendLeft = input.bool('extendLeft', 'Extend Left', false)
const extendRight = input.bool('extendRight', 'Extend Right', true)
const showPrices = input.bool('showPrices', 'Show Prices', true, { legend: false })
const showLevels = input.bool('showLevels', 'Show Levels', true, { legend: false })
const levelsFormat = input.select('levelsFormat', 'Levels format', ['Values', 'Percent'], 'Values', { legend: false })
const labelsPosition = input.select('labelsPosition', 'Labels Position', ['Left', 'Right'], 'Left', { legend: false })
const transparency = input.int('bgTransparency', 'Background Transparency', 85, { min: 0, max: 100, legend: false })

// The levels in drawing order, each with its default on/off state and colour.
const LEVELS = [
  ['neg0650', -0.65, false, '#009688'],
  ['neg0618', -0.618, false, '#009688'],
  ['neg0382', -0.382, false, '#81C784'],
  ['neg0236', -0.236, false, '#F44336'],
  ['l0', 0, true, '#787B86'],
  ['l0236', 0.236, true, '#F44336'],
  ['l0382', 0.382, true, '#81C784'],
  ['l05', 0.5, true, '#4CAF50'],
  ['l0618', 0.618, true, '#009688'],
  ['l065', 0.65, false, '#009688'],
  ['l0786', 0.786, true, '#64B5F6'],
  ['l1', 1, true, '#787B86'],
  ['l1272', 1.272, false, '#81C784'],
  ['l1414', 1.414, false, '#F44336'],
  ['l1618', 1.618, true, '#2962FF'],
  ['l165', 1.65, false, '#2962FF'],
  ['l2618', 2.618, true, '#F44336'],
  ['l265', 2.65, false, '#F44336'],
  ['l3618', 3.618, true, '#9C27B0'],
  ['l365', 3.65, false, '#9C27B0'],
  ['l4236', 4.236, true, '#E91E63'],
  ['l4618', 4.618, false, '#81C784'],
].map(([key, value, on, color]) => ({
  show: input.bool(key, `Level ${value}`, on, { legend: false }),
  value: input.float(key + 'v', `Level ${value} value`, value, { step: 0.001, legend: false }),
  color,
}))

// ---- Zigzag core (shared with autopitchfork) ----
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

// Price text: two decimals, more for small prices (the script can't see the tick size).
function fmt(p) {
  const a = Math.abs(p)
  const d = a === 0 ? 2 : Math.max(2, Math.min(8, 3 - Math.floor(Math.log10(a))))
  return p.toFixed(d)
}
// str.tostring of a level: plain number, no float noise.
const num = (x) => String(Number(x.toPrecision(12)))

const atr = ta.atr(high, low, close, 10)
const thr = atr.map((a, i) => (a === null ? null : (a / close[i]) * 100 * devMult))
const legs = zigzagLegs(thr, depth)

// Below two pivots there is nothing to draw.
if (legs.length >= 2) {
  const last = legs[legs.length - 1]
  const startPrice = reverse ? last.sp : last.ep
  const endPrice = reverse ? last.ep : last.sp
  const height = endPrice - startPrice
  const extend = extendLeft && extendRight ? 'both' : extendLeft ? 'left' : extendRight ? 'right' : 'none'
  const lastBar = bar_count - 1
  const fillFrom = extendLeft ? -500 : last.si
  const fillTo = extendRight ? lastBar + 500 : last.ei
  const opacity = (100 - transparency) / 100

  line(last.si, last.sp, last.ei, last.ep, { color: '#787B86', dash: 'dashed' })
  let previous = null
  for (const level of LEVELS) {
    if (!level.show) continue
    const r = startPrice + height * level.value
    line(last.si, r, last.ei, r, { color: level.color, extend })
    const name = levelsFormat === 'Values' ? num(level.value) : num(level.value * 100) + '%'
    const text = (showLevels ? name : '') + (showPrices ? '(' + fmt(r) + ')' : '')
    if (text) {
      if (labelsPosition === 'Left') label(last.si, r, text, { anchor: 'left', color: 'rgba(0,0,0,0)', textColor: level.color })
      else label(extendRight ? lastBar : last.ei, r, text, { anchor: 'right', color: 'rgba(0,0,0,0)', textColor: level.color })
    }
    if (previous !== null && opacity > 0) box(fillFrom, previous, fillTo, r, { fill: level.color, fillOpacity: opacity })
    previous = r
  }
}
