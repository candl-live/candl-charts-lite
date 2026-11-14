//@version   4
//@name      Williams Fractal
//@short     Fractals
//@placement overlay
//@category  Structure

// The standard "Williams fractal".
// Bar c is an up fractal when the n
// newer bars all have a strictly lower high, and the older side has n strictly
// lower highs after skipping up to 4 bars whose high is <= high[c] (the
// equal-highs tolerance, which sits on the older side). Down fractals mirror
// it on lows. A fractal is only known n bars later, so markers appear late.
// Emitted per bar (down, then up), keeping the most recent 4000.
const n = input.int('periods', 'Periods', 2, { min: 2, max: 50 })

const MAX_MARKERS = 4000

function isFractal(src, c, up) {
  const x = src[c]
  const beats = (y) => (up ? y < x : y > x)
  const ties = (y) => (up ? y <= x : y >= x)
  for (let j = 1; j <= n; j++) if (!beats(src[c + j])) return false
  for (let skip = 0; skip <= 4; skip++) {
    if (c - skip - n < 0) return false
    let ok = true
    for (let k = 1; k <= skip && ok; k++) ok = ties(src[c - k])
    for (let j = 1; j <= n && ok; j++) ok = beats(src[c - skip - j])
    if (ok) return true
  }
  return false
}

const found = []
for (let c = n; c + n < bar_count; c++) {
  if (isFractal(low, c, false)) found.push([c, false])
  if (isFractal(high, c, true)) found.push([c, true])
}

for (const [c, up] of found.slice(-MAX_MARKERS)) {
  if (up) marker(c, { position: 'above', shape: 'triangleUp', color: '#009688' })
  else marker(c, { position: 'below', shape: 'triangleDown', color: '#F44336' })
}
