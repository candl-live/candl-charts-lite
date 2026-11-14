//@version   2
//@name      Williams Alligator
//@short     Alligator
//@placement overlay
//@category  Trend

// The standard Williams Alligator: three SMMAs (Wilder's RMA,
// SMA-seeded) of hl2, each drawn a fixed number of bars into the future.
const jawLength = input.int('jawLength', 'Jaw Length', 13, { min: 1, max: 500 })
const teethLength = input.int('teethLength', 'Teeth Length', 8, { min: 1, max: 500 })
const lipsLength = input.int('lipsLength', 'Lips Length', 5, { min: 1, max: 500 })
const jawOffset = input.int('jawOffset', 'Jaw Offset', 8, { min: -500, max: 500 })
const teethOffset = input.int('teethOffset', 'Teeth Offset', 5, { min: -500, max: 500 })
const lipsOffset = input.int('lipsOffset', 'Lips Offset', 3, { min: -500, max: 500 })

plot(ta.rma(hl2, jawLength), { name: 'jaw', color: '#2962FF', offset: jawOffset })
plot(ta.rma(hl2, teethLength), { name: 'teeth', color: '#E91E63', offset: teethOffset })
plot(ta.rma(hl2, lipsLength), { name: 'lips', color: '#66BB6A', offset: lipsOffset })
