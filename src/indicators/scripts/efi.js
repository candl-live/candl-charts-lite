//@version   3
//@name      Elder Force Index
//@short     EFI
//@placement pane
//@category  Volume
//@needs     volume

// The standard "Elder's force index".
// EMA(Δclose · volume, n). The first bar has no change, so the EMA seeds on
// bars 1…n.
const length = input.int('length', 'Length', 13, { min: 1, max: 500 })

const force = new Array(bar_count).fill(null)
for (let i = 1; i < bar_count; i++) force[i] = (close[i] - close[i - 1]) * volume[i]

plot(ta.ema(force, length), { name: 'efi', color: '#F44336' })
hline(0, { name: 'Zero', color: '#787B86' })
