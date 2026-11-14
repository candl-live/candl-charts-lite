//@version   3
//@name      Accumulation/Distribution
//@short     Accum/Dist
//@placement pane
//@category  Volume
//@needs     volume

// The standard "Accumulation/distribution".
// Running total of money-flow volume: ((close − low) − (high − close))/(high − low)
// · volume, or 0 on a flat bar. Starts at 0 before the first loaded candle.
const values = new Array(bar_count).fill(null)
let total = 0
for (let i = 0; i < bar_count; i++) {
  const range = high[i] - low[i]
  if (range !== 0 && Number.isFinite(range) && Number.isFinite(volume[i])) {
    total += ((2 * close[i] - low[i] - high[i]) / range) * volume[i]
  }
  values[i] = total
}

plot(values, { name: 'adl', color: '#999915' })
