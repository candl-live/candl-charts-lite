//@version   3
//@name      Kaufman Adaptive Moving Average
//@short     KAMA
//@placement overlay
//@category  Moving averages

// The standard "Kaufman's adaptive moving average",
// which calls kama() from the standard ta library:
// Efficiency ratio ER = |src − src[n]| / Σ|Δsrc| over n (0 when price is flat).
// Smoothing constant sc = (ER·(fastα − slowα) + slowα)², with α = 2/(len + 1).
// kama = sc·src + (1 − sc)·kama[1], starting from src on the first bar ER exists.
const src = input.source('source', 'Source', 'close')
const length = input.int('length', 'ER length', 10, { min: 1, max: 500 })
const fastLength = input.int('fast', 'Fast length', 2, { min: 1, max: 500 })
const slowLength = input.int('slow', 'Slow length', 30, { min: 1, max: 500 })

const mom = ta.change(src, length)
const step = ta.change(src, 1).map((x) => (x === null ? null : Math.abs(x)))
const volatility = ta.sum(step, length)
const fastAlpha = 2 / (fastLength + 1)
const slowAlpha = 2 / (slowLength + 1)

const kama = new Array(bar_count).fill(null)
let prev = null
for (let i = 0; i < bar_count; i++) {
  if (mom[i] === null || volatility[i] === null) continue
  const er = volatility[i] !== 0 ? Math.abs(mom[i]) / volatility[i] : 0
  const alpha = Math.pow(er * (fastAlpha - slowAlpha) + slowAlpha, 2)
  const base = prev === null ? src[i] : prev
  prev = alpha * src[i] + (1 - alpha) * base
  kama[i] = prev
}

plot(kama, { name: 'kama', color: '#00897B' })
