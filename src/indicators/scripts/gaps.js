//@version   2
//@name      Gaps
//@short     Gaps
//@placement overlay
//@category  Structure

// The standard "Gaps".
// A gap is a bar whose range doesn't overlap the previous bar's: an up gap
// when low > previous high, a down gap when high < previous low, and only
// when it is at least "Minimal Deviation" % of the 14-bar average high−low
// range (any size before that average exists, as the original's nz() makes it 0).
// Each gap is a box from the previous bar to this one, spanning the empty
// price range, carried right bar by bar until price fills it:
//   - normally the gap closes as soon as price enters it;
//   - with "Close Gaps Partially", the box stops where price entered and a
//     smaller box carries on with what is still unfilled; once price fills
//     the rest, that last smaller box is removed and the earlier ones stay.
// Only the newest "Max Number of Gaps" gaps are kept. An open gap's box ends
// on the last bar (the original extends it to the right edge of the chart).
// The original's "no gaps found" table has no equivalent here.
const closeGapsPartially = input.bool('closePartially', 'Close Gaps Partially', false, { legend: false })
const boxLimit = input.int('maxGaps', 'Max Number of Gaps', 15, { min: 1, max: 500, legend: false })
const minimalDeviation = input.float('minDeviation', 'Minimal Deviation (%)', 30, { min: 1, max: 100, legend: false })
const limitLength = input.bool('limitLength', 'Limit Max Gap Trail Length (bars)', false, { legend: false })
const maxLength = input.int('maxLength', 'Max Gap Trail Length', 300, { min: 1, legend: false })

const UP = { border: '#4CAF50', fill: '#4CAF50' }
const DOWN = { border: '#F23645', fill: '#F23645' }
const MAX_BOXES = 500

const range = new Array(bar_count)
for (let i = 0; i < bar_count; i++) range[i] = high[i] - low[i]
const avgRange = ta.sma(range, 14)

// A gap: `down` is the original's `isBull` field, which the script sets to isGapDown
// (the box sits above price, and rising prices fill it).
// Each box: { left, right, top, bottom, deleted }.
let gaps = []

const fullClose = (gap) => {
  gap.active = false
  if (closeGapsPartially) gap.boxes[gap.boxes.length - 1].deleted = true
}

for (let i = 1; i < bar_count; i++) {
  // The original checks the gaps from earlier bars before it registers this bar's gap.
  for (const gap of gaps) {
    if (!gap.active) continue
    const active = gap.boxes[gap.boxes.length - 1]
    const { top, bottom } = active
    active.right = i
    if ((high[i] > bottom && gap.down) || (low[i] < top && !gap.down)) {
      if (closeGapsPartially) {
        // The filled part stops here; what's left carries on as a new box.
        gap.boxes.push({
          left: i,
          right: i,
          top: gap.down ? active.top : low[i],
          bottom: gap.down ? high[i] : active.bottom,
          deleted: false,
        })
      } else {
        fullClose(gap)
      }
    }
    const tooLong = limitLength && i - active.left >= maxLength
    if ((high[i] > top && gap.down) || (low[i] < bottom && !gap.down) || tooLong) fullClose(gap)
  }

  const minDev = (minimalDeviation / 100) * (avgRange[i] ?? 0)
  const isGapDown = high[i] < low[i - 1] && low[i - 1] - high[i] >= minDev
  const isGapUp = low[i] > high[i - 1] && low[i] - high[i - 1] >= minDev
  if (isGapDown || isGapUp) {
    gaps.push({
      active: true,
      down: isGapDown,
      boxes: [{
        left: i - 1,
        right: i,
        top: isGapDown ? low[i - 1] : low[i],
        bottom: isGapDown ? high[i] : high[i - 1],
        deleted: false,
      }],
    })
    if (gaps.length > boxLimit) gaps = gaps.slice(gaps.length - boxLimit)
  }
}

// Within the box cap, the newest gaps win.
const drawn = []
for (let g = gaps.length - 1; g >= 0 && drawn.length < MAX_BOXES; g--) {
  const gap = gaps[g]
  for (let k = gap.boxes.length - 1; k >= 0 && drawn.length < MAX_BOXES; k--) {
    const b = gap.boxes[k]
    if (b.deleted) continue
    // An open gap's last box was moved to the current bar on every bar,
    // so it already ends on the last one.
    const colors = gap.down ? DOWN : UP
    drawn.push([b.left, b.top, b.right, b.bottom, colors])
  }
}
for (const [i1, p1, i2, p2, colors] of drawn.reverse()) {
  box(i1, p1, i2, p2, { border: colors.border, fill: colors.fill, fillOpacity: 0.15 })
}
