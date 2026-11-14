//@version   3
//@name      Volatility Stop
//@short     VStop
//@placement overlay
//@category  Volatility

// The standard "Volatility stop". Tracks the highest/lowest source
// since the last flip; the stop trails at max − mult·ATR in an uptrend (only
// rising) and min + mult·ATR in a downtrend (only falling), and the trend
// flips when the source crosses it. Until ATR exists the true range is used.
const length = input.int('length', 'Length', 20, { min: 2, max: 500 })
const src = input.source('source', 'Source', 'close')
const factor = input.float('factor', 'Multiplier', 2, { min: 0.25, max: 20, step: 0.25 })

const atr = ta.atr(high, low, close, length)
const stops = new Array(bar_count).fill(null)
const colors = new Array(bar_count).fill(null)
let max = NaN
let min = NaN
let uptrend = true
let stop = NaN
let first = true
for (let i = 0; i < bar_count; i++) {
  const s = src[i]
  if (!Number.isFinite(s)) continue
  if (first) { max = s; min = s }
  // ta.tr variable is na on the first bar (no previous close).
  const tr = i === 0 ? NaN : Math.max(high[i] - low[i], Math.abs(high[i] - close[i - 1]), Math.abs(low[i] - close[i - 1]))
  const atrM = atr[i] !== null ? atr[i] * factor : tr
  max = Math.max(max, s)
  min = Math.min(min, s)
  const next = uptrend ? Math.max(stop, max - atrM) : Math.min(stop, min + atrM)
  stop = Number.isFinite(next) ? next : s
  const prevUp = uptrend
  uptrend = s - stop >= 0
  if (uptrend !== prevUp) {
    max = s
    min = s
    stop = uptrend ? max - atrM : min + atrM
  }
  first = false
  stops[i] = Number.isFinite(stop) ? stop : null
  colors[i] = uptrend ? '#009688' : '#F44336'
}

plot(stops, { name: 'stop', color: '#009688', style: 'cross', colors })
