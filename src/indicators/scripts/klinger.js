//@version   3
//@name      Klinger Oscillator
//@short     KO
//@placement pane
//@category  Volume
//@needs     volume

// The standard "Klinger oscillator".
// The original's simplified Klinger: sv = +volume when hlc3 did not fall,
// −volume otherwise (the first bar, with no prior hlc3, counts as −volume as in
// The original); kvo = EMA(sv, 34) − EMA(sv, 55); signal = EMA(kvo, 13).
// The original hardcodes the three lengths; they stay editable here but out of
// the legend, so it reads like the original's.
const fast = input.int('fast', 'Fast Length', 34, { min: 1, max: 500, legend: false })
const slow = input.int('slow', 'Slow Length', 55, { min: 1, max: 500, legend: false })
const signalLength = input.int('signal', 'Signal Length', 13, { min: 1, max: 500, legend: false })

const sv = new Array(bar_count).fill(null)
for (let i = 0; i < bar_count; i++) {
  sv[i] = i > 0 && hlc3[i] - hlc3[i - 1] >= 0 ? volume[i] : -volume[i]
}
const f = ta.ema(sv, fast)
const s = ta.ema(sv, slow)
const kvo = f.map((x, i) => (x === null || s[i] === null ? null : x - s[i]))

plot(kvo, { name: 'kvo', color: '#2962FF' })
plot(ta.ema(kvo, signalLength), { name: 'signal', color: '#43A047' })
