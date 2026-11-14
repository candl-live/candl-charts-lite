//@version   3
//@name      RCI Ribbon
//@short     RCI Ribbon
//@placement pane
//@category  Oscillators
//@range     -100 100

// The standard "RCI ribbon".
// Three Rank Correlation Indexes (short, middle, long). Each is the Spearman
// rank correlation between price and time over its length, × 100; tied prices
// share the average rank. A length of 1 has nothing to rank and draws nothing.
const src = input.source('source', 'Source', 'close')
const shortLen = input.int('short', 'Short RCI Length', 10, { min: 1, max: 500 })
const middleLen = input.int('middle', 'Middle RCI Length', 30, { min: 1, max: 500 })
const longLen = input.int('long', 'Long RCI Length', 50, { min: 1, max: 500 })

// Sliding-window ranks in O(n) per bar: for each value in the window keep how
// many others are greater (g) and equal (e); its price rank (highest = 1, ties
// averaged) is 1 + g + e/2, and its time rank (newest = 1) is bars ago + 1.
function rci(src, n) {
  const out = new Array(bar_count).fill(null)
  const vals = new Float64Array(n)
  const g = new Float64Array(n)
  const e = new Float64Array(n)
  const denom = n * (n * n - 1)
  let head = 0 // slot of the oldest value
  let count = 0
  for (let t = 0; t < bar_count; t++) {
    const x = src[t]
    if (na(x)) {
      head = 0
      count = 0
      continue
    }
    if (count === n) {
      const z = vals[head]
      for (let k = 1; k < n; k++) {
        const s = (head + k) % n
        if (z > vals[s]) g[s]--
        else if (z === vals[s]) e[s]--
      }
      head = (head + 1) % n
      count--
    }
    let gx = 0
    let ex = 0
    for (let k = 0; k < count; k++) {
      const s = (head + k) % n
      const y = vals[s]
      if (x > y) g[s]++
      else if (x === y) { e[s]++; ex++ }
      else gx++
    }
    const slot = (head + count) % n
    vals[slot] = x
    g[slot] = gx
    e[slot] = ex
    count++
    if (count === n) {
      let d2 = 0
      for (let k = 0; k < n; k++) {
        const s = (head + k) % n
        const d = n - k - (1 + g[s] + e[s] / 2)
        d2 += d * d
      }
      out[t] = (1 - (6 * d2) / denom) * 100
    }
  }
  return out
}

const rciOf = (n) => (n < 2 ? new Array(bar_count).fill(null) : rci(src, n))

plot(rciOf(shortLen), { name: 'short', color: '#2196F3' })
plot(rciOf(middleLen), { name: 'middle', color: '#F23645' })
plot(rciOf(longLen), { name: 'long', color: '#4CAF50' })
hline(0, { name: 'Middle Band', color: '#787B86' })
hline(80, { name: 'Upper Band', color: '#787B86' })
hline(-80, { name: 'Lower Band', color: '#787B86' })
bgfill(80, -80, { color: '#2196F3', opacity: 0.1 })
