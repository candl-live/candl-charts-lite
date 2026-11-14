//@version   4
//@name      Volume Weighted Average Price
//@short     VWAP
//@placement overlay
//@category  Volume
//@needs     volume

// The original's VWAP (the original v6, "Volume-weighted average price"):
//   vwap = Σ(src × volume) / Σ(volume), summed since the start of the current
//   anchor period, which restarts the sums on its first bar (as ta.vwap does
//   when its anchor is true). The chart's first bar always starts a period.
//   The bands are vwap ± multiplier × basis, the basis being the volume-
//   weighted standard deviation sqrt(Σ(v·src²)/Σv − vwap²) in "Standard
//   Deviation" mode, or 1% of vwap in "Percentage" mode.
// Periods follow UTC, as the original's do for 24h crypto markets: Session is
// the day, Week starts Monday 00:00. Earnings, Dividends and Splits need
// corporate-event data no crypto feed has, so they never restart the sums.
// As in the original, only the anchor period shows in the legend.
const hideOnDWM = input.bool('hideOnDWM', 'Hide VWAP on 1D or Above', false, { legend: false })
const anchor = input.select('anchor', 'Anchor Period', ['Session', 'Week', 'Month', 'Quarter', 'Year', 'Decade', 'Century', 'Earnings', 'Dividends', 'Splits'], 'Session')
const src = input.source('source', 'Source', 'hlc3')
const offset = input.int('offset', 'Offset', 0, { min: -500, max: 500, legend: false })
const calcMode = input.select('calcMode', 'Bands Calculation Mode', ['Standard Deviation', 'Percentage'], 'Standard Deviation', { legend: false })
const showBand1 = input.bool('showBand1', 'Show Band #1', true, { legend: false })
const bandMult1 = input.float('bandMult1', 'Bands Multiplier #1', 1, { min: 0, max: 100, step: 0.5, legend: false })
const showBand2 = input.bool('showBand2', 'Show Band #2', false, { legend: false })
const bandMult2 = input.float('bandMult2', 'Bands Multiplier #2', 2, { min: 0, max: 100, step: 0.5, legend: false })
const showBand3 = input.bool('showBand3', 'Show Band #3', false, { legend: false })
const bandMult3 = input.float('bandMult3', 'Bands Multiplier #3', 3, { min: 0, max: 100, step: 0.5, legend: false })

const DAY = 86400000

/** The bar spacing: the smallest gap between two consecutive bars. */
let barMs = Infinity
for (let i = 1; i < Math.min(bar_count, 200); i++) {
  const gap = time[i] - time[i - 1]
  if (gap > 0 && gap < barMs) barMs = gap
}

// timeframe.change(...): the first bar of a new day / week / month / … (UTC).
const periodOf = (t) => {
  const d = new Date(t)
  const year = d.getUTCFullYear()
  const month = d.getUTCMonth()
  switch (anchor) {
    case 'Session': return Math.floor(t / DAY)
    case 'Week': return Math.floor((Math.floor(t / DAY) + 3) / 7) // 1970-01-01 was a Thursday; weeks start Monday
    case 'Month': return year * 12 + month
    case 'Quarter': return year * 4 + Math.floor(month / 3)
    case 'Year': return year
    case 'Decade': return Math.floor(year / 10)
    case 'Century': return Math.floor(year / 100)
    default: return 0 // Earnings, Dividends, Splits: no events on crypto feeds
  }
}

const vwap = new Array(bar_count).fill(null)
const basis = new Array(bar_count).fill(null)
// Hidden on daily and longer charts when asked.
const hidden = hideOnDWM && barMs >= DAY

if (!hidden) {
  let period = null
  let sumSrcVol = 0
  let sumVol = 0
  let sumSrcSrcVol = 0
  for (let i = 0; i < bar_count; i++) {
    const p = periodOf(time[i])
    // A new period, or the chart's first bar (the original: na(src[1]) starts one too,
    // except for the event anchors, which only reset on their own events).
    const isNewPeriod = period === null || (p !== period && anchor !== 'Earnings' && anchor !== 'Dividends' && anchor !== 'Splits')
    period = p
    const s = src[i]
    const v = volume[i]
    if (!Number.isFinite(s) || !Number.isFinite(v)) {
      if (isNewPeriod) {
        sumSrcVol = 0
        sumVol = 0
        sumSrcSrcVol = 0
      }
      continue
    }
    if (isNewPeriod) {
      sumSrcVol = s * v
      sumVol = v
      sumSrcSrcVol = v * s * s
    } else {
      sumSrcVol += s * v
      sumVol += v
      sumSrcSrcVol += v * s * s
    }
    if (sumVol <= 0) continue
    const value = sumSrcVol / sumVol
    const variance = Math.max(sumSrcSrcVol / sumVol - value * value, 0)
    vwap[i] = value
    basis[i] = calcMode === 'Standard Deviation' ? Math.sqrt(variance) : value * 0.01
  }
}

const band = (mult, sign) => vwap.map((value, i) => (value === null ? null : value + sign * basis[i] * mult))

plot(vwap, { name: 'vwap', color: '#E91E63', offset })

const bands = [
  [showBand1, bandMult1, '#4CAF50', '#1'],
  [showBand2, bandMult2, '#808000', '#2'],
  [showBand3, bandMult3, '#089981', '#3'],
]
for (const [show, mult, color, number] of bands) {
  if (!show) continue
  const upper = band(mult, 1)
  const lower = band(mult, -1)
  plot(upper, { name: `upper band ${number}`, color, offset })
  plot(lower, { name: `lower band ${number}`, color, offset })
  fill(upper, lower, { name: `bands fill ${number}`, color, fillOpacity: 0.05, offset })
}
