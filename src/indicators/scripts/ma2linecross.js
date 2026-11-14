//@version   3
//@name      MovingAvg2Line Cross
//@short     MA2Line Cross
//@placement overlay
//@category  Moving averages

// Follows the original's built-in "Two moving averages crossover" strategy
//, drawn as an indicator (no order simulation): a fast
// and a slow SMA of close; a long entry is marked where fast crosses above
// slow, a short entry where it crosses below. As in a strategy with no
// pyramiding, an entry in the direction already held is not marked again.
const fastLength = input.int('fastLength', 'Fast Length', 9, { min: 1, max: 500 })
const slowLength = input.int('slowLength', 'Slow Length', 18, { min: 1, max: 500 })

const fast = ta.sma(close, fastLength)
const slow = ta.sma(close, slowLength)
const up = ta.crossover(fast, slow)
const down = ta.crossunder(fast, slow)
let position = 0
// Collected first: only the newest 5000 are drawn (the marker cap).
const entries = []
for (let i = 0; i < bar_count; i++) {
  if (up[i] && position !== 1) {
    position = 1
    entries.push([i, { position: 'below', shape: 'arrowUp', color: '#2962FF', text: 'MA2CrossLE' }])
  }
  if (down[i] && position !== -1) {
    position = -1
    entries.push([i, { position: 'above', shape: 'arrowDown', color: '#F23645', text: 'MA2CrossSE' }])
  }
}

plot(fast, { name: 'fast', color: '#2962FF' })
plot(slow, { name: 'slow', color: '#FF6D00' })

for (const [index, options] of entries.slice(-5000)) marker(index, options)
