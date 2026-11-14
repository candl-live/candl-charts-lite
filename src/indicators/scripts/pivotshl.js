//@version   4
//@name      Pivot Points High Low
//@short     Pivots HL
//@placement overlay
//@category  Structure

// The standard "Pivot points high low": a label with the price at each
// pivot high (above) and pivot low (below), confirmed `right` bars later.
// Pivot rule (ta.pivothigh as we read it; ties `verify`): bar c is a
// pivot high when no bar in the `left` older bars is higher (equal is fine)
// and every one of the `right` newer bars is strictly lower. Lows mirror it.
// Labels are created in confirmation order; only the most recent 500 are
// kept.
const leftH = input.int('leftHigh', 'Pivot high left', 10, { min: 1, max: 200 })
const rightH = input.int('rightHigh', 'Pivot high right', 10, { min: 1, max: 200 })
const leftL = input.int('leftLow', 'Pivot low left', 10, { min: 1, max: 200 })
const rightL = input.int('rightLow', 'Pivot low right', 10, { min: 1, max: 200 })

const MAX_LABELS = 500

// Pivot at bar c (stdlib candidate: ta.pivothigh / ta.pivotlow).
function isPivot(src, c, left, right, isHigh) {
  if (c - left < 0 || c + right >= bar_count) return false
  const x = src[c]
  if (!Number.isFinite(x)) return false
  for (let j = 1; j <= left; j++) {
    const y = src[c - j]
    if (!Number.isFinite(y) || (isHigh ? y > x : y < x)) return false
  }
  for (let j = 1; j <= right; j++) {
    const y = src[c + j]
    if (!Number.isFinite(y) || (isHigh ? y >= x : y <= x)) return false
  }
  return true
}

// Price text: two decimals, more for small prices (the script can't see the tick size).
function fmt(p) {
  const d = p === 0 ? 2 : Math.max(2, Math.min(8, 3 - Math.floor(Math.log10(Math.abs(p)))))
  return p.toFixed(d)
}

const out = []
for (let t = 0; t < bar_count; t++) {
  const ch = t - rightH
  if (ch >= 0 && isPivot(high, ch, leftH, rightH, true)) out.push([ch, high[ch], true])
  const cl = t - rightL
  if (cl >= 0 && isPivot(low, cl, leftL, rightL, false)) out.push([cl, low[cl], false])
}

for (const [c, p, isHigh] of out.slice(-MAX_LABELS)) {
  label(c, p, fmt(p), {
    anchor: isHigh ? 'above' : 'below',
    color: '#FFFFFF',
    textColor: '#131722',
  })
}
