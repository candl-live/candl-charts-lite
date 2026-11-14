//@version   2
//@name      Volume Delta
//@short     Volume Delta
//@placement pane
//@category  Volume
//@needs     volume

// The standard "Volume delta": each bar's up
// volume − down volume, from the standard ta library,
// requestVolumeDelta(). The original draws it as a candle from 0 to the delta,
// its wicks at the highest and lowest running delta among the bar's intrabars;
// with one split per chart bar the wicks fall on the body, so a column from 0
// shows the same thing. Teal when the delta is positive, red otherwise.
// The "1 tick" data aggregation needs tick data, which candles don't have.
// The original splits each bar's volume into up and down volume from intrabars
// of a lower timeframe (1 minute on intraday charts, 5 minutes on daily, 60
// above), classifying each intrabar by the library's rule: up when it closed
// above its open, down when below; on an unchanged close-vs-open, up or down by
// the close vs the previous close; otherwise the previous intrabar's side.
// There is no intrabar data here, so the split is per chart bar ("Delta from"):
//   Candle direction  that same rule applied to the chart's own bars, which is
//                     what the original computes with "Use custom timeframe" set
//                     to the chart's timeframe;
//   Taker buy volume  the exchange's own split, where the feed has it
//                     (up = taker buy volume, down = the rest);
//   Auto              taker buy volume where the feed has it, else the candle rule.
const deltaFrom = input.select('deltaFrom', 'Delta from', ['Auto', 'Candle direction', 'Taker buy volume'], 'Auto', { legend: false })

// Up volume (≥ 0) and down volume (≤ 0) per bar.
const upVol = new Array(bar_count).fill(null)
const downVol = new Array(bar_count).fill(null)
let isBuy = true
for (let i = 0; i < bar_count; i++) {
  // The library's up/down state carries from bar to bar.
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
const colors = delta.map((d) => (d === null ? null : d > 0 ? '#089981' : '#F23645'))

hline(0, { name: 'Zero', color: '#787B86' })
histogram(delta, { name: 'volume delta', color: '#089981', colors })
