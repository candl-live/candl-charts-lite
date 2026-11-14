//@version   2
//@name      McGinley Dynamic
//@short     McGinley Dynamic
//@placement overlay
//@category  Moving averages

// md = md[1] + (src − md[1]) / (n · (src / md[1])⁴), seeded with EMA(src, n)
// on its first bar. Tracks price faster in down moves than in up moves.
const length = input.int('length', 'Length', 14, { min: 1, max: 500 })
const src = input.source('source', 'Source', 'close')

const seed = ta.ema(src, length)
const md = new Array(bar_count).fill(null)
let prev = null
for (let i = 0; i < bar_count; i++) {
  const x = src[i]
  if (prev === null) {
    if (seed[i] !== null) prev = seed[i]
  } else if (Number.isFinite(x) && prev !== 0) {
    prev = prev + (x - prev) / (length * Math.pow(x / prev, 4))
  }
  if (prev !== null && Number.isFinite(x)) md[i] = prev
}

plot(md, { name: 'mcginley', color: '#5C6BC0' })
