//@version   3
//@name      Up/Down Volume
//@short     Up/Dn Vol
//@placement pane
//@category  Volume
//@needs     volume

// The standard "Up/down volume": up volume as a
// green column above zero, down volume as a red one below, and the delta
// (their sum) as a mark, green when positive and red otherwise.
// Each bar's volume is split into the two
// as follows.
// The usual split of each bar's volume into up and down volume reads intrabars
// of a lower timeframe (1 minute on intraday charts, 5 minutes on daily, 60
// above), classifying each intrabar by one rule: up when it closed
// above its open, down when below; on an unchanged close-vs-open, up or down by
// the close vs the previous close; otherwise the previous intrabar's side.
// There is no intrabar data here, so the split is per chart bar ("Delta from"):
//   Candle direction  that same rule applied to the chart's own bars, which is
//                     what the usual split comes to when its lower timeframe
//                     is the chart's own;
//   Taker buy volume  the exchange's own split, where the feed has it
//                     (up = taker buy volume, down = the rest);
//   Auto              taker buy volume where the feed has it, else the candle rule.
const deltaFrom = input.select('deltaFrom', 'Delta from', ['Auto', 'Candle direction', 'Taker buy volume'], 'Auto', { legend: false })

// Up volume (≥ 0) and down volume (≤ 0) per bar.
const upVol = new Array(bar_count).fill(null)
const downVol = new Array(bar_count).fill(null)
let isBuy = true
for (let i = 0; i < bar_count; i++) {
  // The up/down state carries from bar to bar.
  if (close[i] > open[i]) isBuy = true
  else if (close[i] < open[i]) isBuy = false
  else if (i > 0 && close[i] > close[i - 1]) isBuy = true
  else if (i > 0 && close[i] < close[i - 1]) isBuy = false
  const v = volume[i]
  if (!Number.isFinite(v)) continue
  const b = buyVolume[i]
  if (deltaFrom !== 'Candle direction' && Number.isFinite(b)) {
    upVol[i] = b
    downVol[i] = -(v - b)
  } else if (deltaFrom !== 'Taker buy volume') {
    upVol[i] = isBuy ? v : 0
    downVol[i] = isBuy ? 0 : -v
  }
}
const delta = upVol.map((u, i) => (u === null ? null : u + downVol[i]))
const deltaColors = delta.map((d) => (d === null ? null : d > 0 ? '#4CAF50' : '#F23645'))

histogram(upVol, { name: 'up volume', color: 'rgba(76, 175, 80, 0.4)' })
histogram(downVol, { name: 'down volume', color: 'rgba(242, 54, 69, 0.4)' })
plot(delta, { name: 'delta', color: '#4CAF50', style: 'cross', colors: deltaColors })
