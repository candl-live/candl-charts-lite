//@version   2
//@name      Volume
//@short     Vol
//@placement pane
//@category  Volume
//@needs     volume

// Volume as two histograms colored by candle direction: "up" holds the volume
// of bars that closed at or above their open, "down" the rest. Exactly one is
// set per bar. The pane auto-fit anchors histograms at zero, so the scale is
// [0, max volume].
const up = new Array(bar_count).fill(null)
const down = new Array(bar_count).fill(null)
for (let i = 0; i < bar_count; i++) {
  if (close[i] >= open[i]) up[i] = volume[i]
  else down[i] = volume[i]
}

histogram(up, { name: 'up', color: '#26a69a' })
histogram(down, { name: 'down', color: '#ef5350' })
