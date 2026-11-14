//@version   4
//@name      Auto Fib Extension
//@short     Auto Fib Ext
//@placement overlay
//@category  Structure

// The standard "Auto fib extension". It doesn't
// use the Zig Zag: it keeps its own lists of pivot highs and lows.
// A pivot, with len = floor(depth / 2), is the bar len back when no bar within
// len bars on either side is higher (for a high; equal is fine), found once
// len bars have passed. While the latest pivot is a high, a new pivot high
// replaces it only when higher (otherwise it is dropped); lows mirror it.
// On the last bar it walks back from the newest pivots to find A → B → C:
// take the newest high and low, fold any later same-side pivot that beats C
// into C, then A is the pivot before C on C's side. The swing B → C must
// retrace between 0.236 and 1 of A → B; if not, C is dropped and it looks one
// pivot further back.
// Levels: price = C + (B − A) · ratio ("Reverse" flips the sign), from B to C,
// extended right by default, a label per level and a fill to the previous
// shown level. Boxes can't be extended, so a fill runs 500 bars past the last
// bar (and as far left when extending left) where a line fill would follow the lines.
const depth = input.int('depth', 'Depth', 10, { min: 2, max: 500 })
const reverse = input.bool('reverse', 'Reverse', false, { legend: false })
const extendLeft = input.bool('extendLeft', 'Extend Left', false, { legend: false })
const extendRight = input.bool('extendRight', 'Extend Right', true, { legend: false })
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

const UPPER = 0.236
const LOWER = 1

// The original's `depth / 2` is fractional for an odd depth; the bar offset truncates
// while the window runs the full 2 · (depth / 2) = depth bars.
const len = Math.floor(depth / 2)
function pivotAt(src, t, isHigh) {
  if (t < depth / 2) return null
  const c = t - len
  const price = Number.isFinite(src[c]) ? src[c] : 0
  for (let i = 0; i <= depth && t - i >= 0; i++) {
    const v = src[t - i]
    if (isHigh ? v > price : v < price) return null
  }
  return { i: c, p: price }
}

const highs = []
const lows = []
for (let t = 0; t < bar_count; t++) {
  let H = pivotAt(high, t, true)
  let L = pivotAt(low, t, false)
  if (highs.length > 0 && lows.length > 0) {
    const lastH = highs[highs.length - 1]
    const lastL = lows[lows.length - 1]
    if (lastH.i > lastL.i) {
      if (H !== null && H.p > lastH.p) highs[highs.length - 1] = H
      H = null
    } else {
      if (L !== null && L.p < lastL.p) lows[lows.length - 1] = L
      L = null
    }
  }
  if (H !== null) highs.push(H)
  if (L !== null) lows.push(L)
}

// The walk on the last bar, on copies.
let result = null
{
  const hs = highs.slice()
  const ls = lows.slice()
  while (hs.length > 0 && ls.length > 0) {
    let lastH = hs.pop()
    const lastL = ls.pop()
    let isHighLast = lastH.i > lastL.i
    const same = isHighLast ? hs : ls
    // Later pivots on C's side: a higher one becomes C, the rest go. (Lows
    // compare with lastH too, where none can be later than lastL.)
    while (same.length > 0) {
      const p = same[same.length - 1]
      if (p.i < lastL.i) break
      same.pop()
      if (p.p > lastH.p) lastH = p
    }
    if (hs.length === 0 || ls.length === 0) break
    isHighLast = lastH.i > lastL.i
    const prev = (isHighLast ? hs : ls)[(isHighLast ? hs : ls).length - 1]
    const startPrice = prev.p
    if (isHighLast) {
      const endPrice = lastL.p
      const diff = Math.abs(startPrice - endPrice)
      if (lastH.p > endPrice + diff * LOWER || lastH.p < endPrice + diff * UPPER) {
        ls.push(lastL)
        continue
      }
      result = { A: prev, B: lastL, C: lastH, isHighLast }
    } else {
      const endPrice = lastH.p
      const diff = Math.abs(startPrice - endPrice)
      if (lastL.p < endPrice - diff * LOWER || lastL.p > endPrice - diff * UPPER) {
        hs.push(lastH)
        continue
      }
      result = { A: prev, B: lastH, C: lastL, isHighLast }
    }
    break
  }
}

// Price text: two decimals, more for small prices (the script can't see the tick size).
function fmt(p) {
  const a = Math.abs(p)
  const d = a === 0 ? 2 : Math.max(2, Math.min(8, 3 - Math.floor(Math.log10(a))))
  return p.toFixed(d)
}
// str.tostring of a level: plain number, no float noise.
const num = (x) => String(Number(x.toPrecision(12)))

if (result) {
  const { A, B, C, isHighLast } = result
  // diff = ±|A − B| signed toward C's side of B, base = C.
  const diff = (isHighLast ? -1 : 1) * Math.abs(A.p - B.p)
  const sign = reverse ? -1 : 1
  const extend = extendLeft && extendRight ? 'both' : extendLeft ? 'left' : extendRight ? 'right' : 'none'
  const lastBar = bar_count - 1
  const fillFrom = extendLeft ? -500 : B.i
  const fillTo = extendRight ? lastBar + 500 : C.i
  const opacity = (100 - transparency) / 100

  line(A.i, A.p, B.i, B.p, { color: '#F23645', dash: 'dashed' })
  line(B.i, B.p, C.i, C.p, { color: '#4CAF50', dash: 'dashed' })
  let previous = null
  for (const level of LEVELS) {
    if (!level.show) continue
    const r = C.p + sign * diff * level.value
    line(B.i, r, C.i, r, { color: level.color, extend })
    const name = levelsFormat === 'Values' ? num(level.value) : num(level.value * 100) + '%'
    const text = (showLevels ? name : '') + (showPrices ? '(' + fmt(r) + ')' : '')
    if (text) {
      if (labelsPosition === 'Left') label(B.i, r, text, { anchor: 'left', color: 'rgba(0,0,0,0)', textColor: level.color })
      else label(extendRight ? lastBar : C.i, r, text, { anchor: 'right', color: 'rgba(0,0,0,0)', textColor: level.color })
    }
    if (previous !== null && opacity > 0) box(fillFrom, previous, fillTo, r, { fill: level.color, fillOpacity: opacity })
    previous = r
  }
}
