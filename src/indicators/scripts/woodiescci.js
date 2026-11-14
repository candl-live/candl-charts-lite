//@version   3
//@name      Woodies CCI
//@short     Woodies CCI
//@placement pane
//@category  Oscillators

// The standard "Woodies CCI".
// CCI(close, 14) drawn as a histogram plus a turbo CCI(close, 6) line. A
// histogram bar is teal once the previous five CCI-14 bars were all above
// zero and red once they were all below. Otherwise the original colors it by
// its own side, inverted: teal below zero, red at or above it.
const turboLength = input.int('turbo', 'CCI Turbo Length', 6, { min: 3, max: 14 })
const cciLength = input.int('length', 'CCI 14 Length', 14, { min: 7, max: 20 })

const turbo = ta.cci(close, turboLength)
const cci = ta.cci(close, cciLength)

const UP = '#009688'
const DOWN = '#F44336'
// The original compares na as false, so a missing earlier value breaks a streak.
const streak = (i, above) => {
  for (let k = 1; k <= 5; k++) {
    const v = i - k >= 0 ? cci[i - k] : null
    if (v === null || !(above ? v > 0 : v < 0)) return false
  }
  return true
}
const colors = cci.map((v, i) => (v === null ? null : streak(i, true) ? UP : streak(i, false) ? DOWN : v < 0 ? UP : DOWN))

histogram(cci, { name: 'histogram', color: DOWN, colors })
plot(turbo, { name: 'turbo', color: UP })
plot(cci, { name: 'cci', color: DOWN })

hline(0, { name: 'Zero Line', color: '#787B86', dash: 'solid' })
hline(100, { name: 'Hundred Line', color: '#787B86', dash: 'dotted' })
hline(-100, { name: 'Minus Line', color: '#787B86', dash: 'dotted' })
