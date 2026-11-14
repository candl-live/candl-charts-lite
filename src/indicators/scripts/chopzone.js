//@version   3
//@name      Chop Zone
//@short     ChopZone
//@placement pane
//@category  Trend

// The angle of EMA(close, 34) over one bar, scaled by the 30-bar high–low
// range, bucketed into nine colors: turquoise / greens for rising, yellow for
// flat, oranges / reds for falling.
// The standard "Chop zone". The original plots a
// column of 1 on every bar; where the angle can't be computed yet (the first
// 34 bars) every color test fails and the column is yellow.
const periods = 30
const hh = ta.highest(high, periods)
const ll = ta.lowest(low, periods)
const e = ta.ema(close, 34)

const values = new Array(bar_count).fill(1)
const colors = new Array(bar_count).fill('#FDD835')
for (let i = 1; i < bar_count; i++) {
  if (hh[i] === null || ll[i] === null || e[i] === null || e[i - 1] === null) continue
  const span = (25 / (hh[i] - ll[i])) * ll[i]
  const y2 = ((e[i - 1] - e[i]) / hlc3[i]) * span
  const hyp = Math.sqrt(1 + y2 * y2)
  const raw = Math.round((180 * Math.acos(1 / hyp)) / Math.PI)
  const angle = y2 > 0 ? -raw : raw
  if (!Number.isFinite(angle)) continue
  colors[i] =
    angle >= 5 ? '#26C6DA'
      : angle >= 3.57 ? '#43A047'
        : angle >= 2.14 ? '#A5D6A7'
          : angle >= 0.71 ? '#009688'
            : angle <= -5 ? '#D50000'
              : angle <= -3.57 ? '#E91E63'
                : angle <= -2.14 ? '#FF6D00'
                  : angle <= -0.71 ? '#FFB74D'
                    : '#FDD835'
}

histogram(values, { name: 'chop zone', color: '#FDD835', colors })
