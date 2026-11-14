//@version   2
//@name      MovingAvg Cross
//@short     MAvg Cross
//@placement overlay
//@category  Moving averages

// The standard MovingAvg Cross strategy as an indicator. Counts the
// consecutive bars close has been above (below) SMA(close, n); when the count
// reaches `confirmBars`, a long (short) entry is marked on that bar. As in a
// strategy with no pyramiding, an entry in the direction already held is not
// marked again.
const length = input.int('length', 'Length', 9, { min: 1, max: 500 })
const confirmBars = input.int('confirmBars', 'Confirm Bars', 1, { min: 1, max: 100 })

const ma = ta.sma(close, length)
let bcount = 0
let scount = 0
let position = 0
// Collected first: only the newest 5000 are drawn (the marker cap).
const entries = []
for (let i = 0; i < bar_count; i++) {
  const m = ma[i]
  bcount = m !== null && close[i] > m ? bcount + 1 : 0
  scount = m !== null && close[i] < m ? scount + 1 : 0
  if (bcount === confirmBars && position !== 1) {
    position = 1
    entries.push([i, { position: 'below', shape: 'arrowUp', color: '#2962FF', text: 'MACrossLE' }])
  }
  if (scount === confirmBars && position !== -1) {
    position = -1
    entries.push([i, { position: 'above', shape: 'arrowDown', color: '#F23645', text: 'MACrossSE' }])
  }
}

plot(ma, { name: 'ma', color: '#2962FF' })

for (const [index, options] of entries.slice(-5000)) marker(index, options)
