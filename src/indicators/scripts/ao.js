//@version   4
//@name      Awesome Oscillator
//@short     AO
//@placement pane
//@category  Oscillators

// The standard "Awesome oscillator".
// SMA(hl2, 5) − SMA(hl2, 34), drawn as columns from zero: green when the
// value is higher than on the previous bar, red when it is the same or lower
// (the first bar, with nothing to compare against, is green). The original
// fixes the lengths at 5 and 34; they stay adjustable here but out of the
// legend, so it reads "AO" as there.
const fast = input.int('fast', 'Fast', 5, { min: 1, max: 500, legend: false })
const slow = input.int('slow', 'Slow', 34, { min: 1, max: 500, legend: false })

const f = ta.sma(hl2, fast)
const s = ta.sma(hl2, slow)
const ao = f.map((v, i) => (v === null || s[i] === null ? null : v - s[i]))
// diff <= 0 is false when diff is na (the original), so a bar with no previous value is green.
const colors = ao.map((v, i) => {
  if (v === null) return null
  const prev = i > 0 ? ao[i - 1] : null
  return prev !== null && v - prev <= 0 ? '#F44336' : '#009688'
})

histogram(ao, { name: 'ao', color: '#009688', upColor: '#009688', downColor: '#F44336', signed: true, colors })
