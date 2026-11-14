//@version   3
//@name      Fisher Transform
//@short     Fisher
//@placement pane
//@category  Oscillators

// The standard "Fisher transform".
// hl2 is normalised to its n-bar
// range, smoothed (v = .66·(x − .5) + .67·v[1], clamped to ±.999), then
// fish = .5·ln((1 + v)/(1 − v)) + .5·fish[1]. Trigger = fish one bar back.
// As in the original, a na bar (flat window) resets both recursions to 0 (nz).
const length = input.int('length', 'Length', 9, { min: 1, max: 500 })

const hh = ta.highest(hl2, length)
const ll = ta.lowest(hl2, length)
const fish = new Array(bar_count).fill(null)
const trigger = new Array(bar_count).fill(null)
let value = null
let prevFish = null
for (let i = 0; i < bar_count; i++) {
  let v = null
  if (hh[i] !== null && ll[i] !== null && hh[i] !== ll[i] && !na(hl2[i])) {
    v = 0.66 * ((hl2[i] - ll[i]) / (hh[i] - ll[i]) - 0.5) + 0.67 * (value ?? 0)
    v = v > 0.99 ? 0.999 : v < -0.99 ? -0.999 : v
  }
  const f = v === null ? null : 0.5 * Math.log((1 + v) / (1 - v)) + 0.5 * (prevFish ?? 0)
  fish[i] = f
  trigger[i] = i > 0 ? fish[i - 1] : null
  value = v
  prevFish = f
}

hline(1.5, { name: '1.5', color: '#E91E63' })
hline(0.75, { name: '0.75', color: '#787B86' })
hline(0, { name: '0', color: '#E91E63' })
hline(-0.75, { name: '-0.75', color: '#787B86' })
hline(-1.5, { name: '-1.5', color: '#E91E63' })
plot(fish, { name: 'fisher', color: '#2962FF' })
plot(trigger, { name: 'trigger', color: '#FF6D00' })
