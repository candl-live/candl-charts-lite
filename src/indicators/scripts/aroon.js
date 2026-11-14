//@version   3
//@name      Aroon
//@short     Aroon
//@placement pane
//@category  Trend
//@range     0 100

// The standard "Aroon".
// Aroon Up = 100·(n − bars since the highest high)/n over the last n + 1 bars;
// Aroon Down is the same for the lowest low. Ties go to the newest bar (the original).
const length = input.int('length', 'Length', 14, { min: 1, max: 5000 })

const hb = ta.highestbars(high, length + 1)
const lb = ta.lowestbars(low, length + 1)

plot(hb.map((b) => (b === null ? null : (100 * (b + length)) / length)), { name: 'upper', color: '#FB8C00' })
plot(lb.map((b) => (b === null ? null : (100 * (b + length)) / length)), { name: 'lower', color: '#2962FF' })
