//@version   4
//@name      Average True Range
//@short     ATR
//@placement pane
//@category  Volatility

// The standard "Average true range".
// The true range smoothed by the chosen MA: RMA (Wilder's ATR) by default.
// The first bar, with no previous close, uses high − low (ta.tr(true)).
const period = input.int('period', 'Length', 14, { min: 1, max: 5000 })
const smoothing = input.select('smoothing', 'Smoothing', ['RMA', 'SMA', 'EMA', 'WMA'], 'RMA')

const tr = ta.tr(high, low, close)
const atr = smoothing === 'SMA' ? ta.sma(tr, period)
  : smoothing === 'EMA' ? ta.ema(tr, period)
    : smoothing === 'WMA' ? ta.wma(tr, period)
      : ta.rma(tr, period)

plot(atr, { name: 'atr', color: '#B71C1C' })
