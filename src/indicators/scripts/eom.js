//@version   3
//@name      Ease of Movement
//@short     EOM
//@placement pane
//@category  Volume
//@needs     volume

// The standard "Ease of movement".
// SMA(divisor · Δhl2 · (high − low) / volume, n). A zero-volume bar has no
// value (division by zero), so the windows that hold it have none either.
// The original draws no zero line here.
const length = input.int('length', 'Length', 14, { min: 1, max: 500 })
const divisor = input.int('divisor', 'Divisor', 10000, { min: 1, max: 1e9 })

const raw = new Array(bar_count).fill(null)
for (let i = 1; i < bar_count; i++) {
  if (!(volume[i] > 0)) continue
  raw[i] = (divisor * (hl2[i] - hl2[i - 1]) * (high[i] - low[i])) / volume[i]
}

plot(ta.sma(raw, length), { name: 'eom', color: '#43A047' })
