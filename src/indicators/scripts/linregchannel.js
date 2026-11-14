//@version   3
//@name      Linear Regression Channel
//@short     LinReg
//@placement overlay
//@category  Bands & channels

// The standard "Linear regression channel". Fits a least-squares line
// to the last `count` bars only (drawn as line shapes, not a series). The
// bands sit ± dev × the residuals' standard deviation (divided by count − 1),
// or at the largest high/low deviation when "Use Upper/Lower Deviation" is
// off. A label at the channel's start shows Pearson's R. As in the original,
// the base line is red and both band lines blue. The original also shades
// between the lines (linefill); this runtime has no line fill, so it doesn't.
const count = input.int('count', 'Length', 100, { min: 1, max: 5000 })
const src = input.source('source', 'Source', 'close')
const useUpper = input.bool('useUpperDev', 'Use Upper Deviation', true)
const upperMult = input.float('upperDev', 'Upper Deviation', 2, { min: 0, max: 50, step: 0.1 })
const useLower = input.bool('useLowerDev', 'Use Lower Deviation', true)
const lowerMult = input.float('lowerDev', 'Lower Deviation', 2, { min: 0, max: 50, step: 0.1 })
const showPearson = input.bool('showPearson', "Show Pearson's R", true)
const extendLeft = input.bool('extendLeft', 'Extend Lines Left', false)
const extendRight = input.bool('extendRight', 'Extend Lines Right', true)

const last = bar_count - 1
if (count > 1 && last - count + 1 >= 0) {
  // calcSlope: x = 1 at the newest bar, count at the oldest.
  let sumX = 0, sumY = 0, sumXSqr = 0, sumXY = 0
  for (let i = 0; i < count; i++) {
    const val = src[last - i]
    const per = i + 1
    sumX += per
    sumY += val
    sumXSqr += per * per
    sumXY += val * per
  }
  const slope = (count * sumXY - sumX * sumY) / (count * sumXSqr - sumX * sumX)
  const average = sumY / count
  const intercept = average - (slope * sumX) / count + slope
  const startPrice = intercept + slope * (count - 1)
  const endPrice = intercept

  // calcDev
  let upDev = 0, dnDev = 0, stdDevAcc = 0, dsxx = 0, dsyy = 0, dsxy = 0
  const periods = count - 1
  const daY = intercept + (slope * periods) / 2
  let val = intercept
  for (let j = 0; j <= periods; j++) {
    let price = high[last - j] - val
    if (price > upDev) upDev = price
    price = val - low[last - j]
    if (price > dnDev) dnDev = price
    price = src[last - j]
    const dxt = price - average
    const dyt = val - daY
    price -= val
    stdDevAcc += price * price
    dsxx += dxt * dxt
    dsyy += dyt * dyt
    dsxy += dxt * dyt
    val += slope
  }
  const stdDev = Math.sqrt(stdDevAcc / (periods === 0 ? 1 : periods))
  const pearsonR = dsxx === 0 || dsyy === 0 ? 0 : dsxy / Math.sqrt(dsxx * dsyy)

  const up = useUpper ? upperMult * stdDev : upDev
  const dn = useLower ? lowerMult * stdDev : dnDev
  const extend = extendLeft && extendRight ? 'both' : extendLeft ? 'left' : extendRight ? 'right' : 'none'
  const i1 = last - count + 1
  if (Number.isFinite(startPrice) && Number.isFinite(endPrice)) {
    line(i1, startPrice, last, endPrice, { color: '#F23645', width: 1, extend })
    line(i1, startPrice + up, last, endPrice + up, { color: '#2196F3', width: 1, extend })
    line(i1, startPrice - dn, last, endPrice - dn, { color: '#2196F3', width: 1, extend })
    if (showPearson) {
      // The original's "#.################": up to 16 decimals, trailing zeros dropped.
      const text = pearsonR.toFixed(16).replace(/0+$/, '').replace(/\.$/, '')
      label(i1, startPrice - dn, text, { color: 'rgba(255,255,255,0)', textColor: '#2196F3', anchor: 'below' })
    }
  }
}
