//@version   4
//@name      Williams %R
//@short     %R
//@placement pane
//@category  Oscillators
//@range     -100 0

// The standard "Williams percent range".
// Where the source sits in the lookback's high–low range, scaled to
// [−100, 0]: 100 × (src − highest high) / (highest high − lowest low), so 0 at
// the period high and −100 at the period low. A flat window has no value
// (division by zero).
const period = input.int('period', 'Length', 14, { min: 1 })
const src = input.source('source', 'Source', 'close')

const hh = ta.highest(high, period)
const ll = ta.lowest(low, period)
const values = hh.map((h, i) => (h === null || ll[i] === null || h === ll[i] ? null : (100 * (src[i] - h)) / (h - ll[i])))

hline(-20, { name: 'Upper Band', color: '#787B86' })
hline(-50, { name: 'Middle Band', color: '#787B86', dash: 'dotted' })
hline(-80, { name: 'Lower Band', color: '#787B86' })
bgfill(-20, -80, { color: '#7E57C2', opacity: 0.1 })

plot(values, { name: 'williamsr', color: '#7E57C2' })
