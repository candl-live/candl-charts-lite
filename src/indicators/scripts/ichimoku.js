//@version   3
//@name      Ichimoku Cloud
//@short     Ichimoku
//@placement overlay
//@category  Trend

// The standard "Ichimoku cloud". donchian(n) = (lowest low + highest
// high) / 2. Conversion = donchian(9), Base = donchian(26), Leading Span A =
// (conversion + base) / 2 and Leading Span B = donchian(52), both drawn
// displacement − 1 bars ahead (into the future); Lagging Span = close drawn
// displacement − 1 bars back. The cloud is green while A > B, red otherwise.
const conversionPeriods = input.int('conversion', 'Conversion Line Length', 9, { min: 1, max: 500 })
const basePeriods = input.int('base', 'Base Line Length', 26, { min: 1, max: 500 })
const spanBPeriods = input.int('spanB', 'Leading Span B Length', 52, { min: 1, max: 500 })
const displacement = input.int('displacement', 'Lagging Span', 26, { min: 1, max: 500 })

const donchian = (len) => {
  const hh = ta.highest(high, len)
  const ll = ta.lowest(low, len)
  return hh.map((h, i) => (h === null || ll[i] === null ? null : (ll[i] + h) / 2))
}
const conversion = donchian(conversionPeriods)
const base = donchian(basePeriods)
const spanA = conversion.map((c, i) => (c === null || base[i] === null ? null : (c + base[i]) / 2))
const spanB = donchian(spanBPeriods)
const ahead = displacement - 1

// Two fills, one per cloud color. Each keeps the bar on either side of a
// color change so the two halves meet without a gap.
const up = spanA.map((a, i) => a !== null && spanB[i] !== null && a > spanB[i])
const upA = new Array(bar_count).fill(null)
const upB = new Array(bar_count).fill(null)
const dnA = new Array(bar_count).fill(null)
const dnB = new Array(bar_count).fill(null)
for (let i = 0; i < bar_count; i++) {
  if (spanA[i] === null || spanB[i] === null) continue
  const prevUp = i > 0 && spanA[i - 1] !== null && spanB[i - 1] !== null ? up[i - 1] : up[i]
  if (up[i] || prevUp) { upA[i] = spanA[i]; upB[i] = spanB[i] }
  if (!up[i] || !prevUp) { dnA[i] = spanA[i]; dnB[i] = spanB[i] }
}

plot(conversion, { name: 'conversion', color: '#0097A7' })
plot(base, { name: 'base', color: '#B71C1C' })
plot(close.map((x) => x), { name: 'lagging', color: '#43A047', offset: -ahead })
plot(spanA, { name: 'span a', color: '#A5D6A7', offset: ahead })
plot(spanB, { name: 'span b', color: '#EF9A9A', offset: ahead })
fill(upA, upB, { name: 'cloud up', color: '#43A047', fillOpacity: 0.1, offset: ahead })
fill(dnA, dnB, { name: 'cloud down', color: '#F44336', fillOpacity: 0.1, offset: ahead })
