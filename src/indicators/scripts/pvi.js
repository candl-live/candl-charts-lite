//@version   3
//@name      Positive Volume Index
//@short     PVI
//@placement pane
//@category  Volume
//@needs     volume

// The standard "Positive volume index": ta.pvi × 1000, plus
// its EMA. ta.pvi starts at 1 and, on a bar whose volume rises vs the
// previous bar (a missing volume counts as 0), grows by the close's
// one-bar rate of change: index += index · (close − close[1]) / close[1].
// Otherwise, or when either close is 0 or missing, it holds.
const emaLength = input.int('emaLength', 'EMA length', 255, { min: 1, max: 5000 })

const values = new Array(bar_count).fill(null)
let index = 1000
for (let i = 0; i < bar_count; i++) {
  const prevVolume = i > 0 && Number.isFinite(volume[i - 1]) ? volume[i - 1] : 0
  const v = Number.isFinite(volume[i]) ? volume[i] : 0
  const c = Number.isFinite(close[i]) ? close[i] : 0
  const pc = i > 0 && Number.isFinite(close[i - 1]) ? close[i - 1] : 0
  if (c !== 0 && pc !== 0 && v > prevVolume) index += (index * (c - pc)) / pc
  values[i] = index
}

plot(values, { name: 'pvi', color: '#2962FF' })
plot(ta.ema(values, emaLength), { name: 'ema', color: '#FF9800' })
