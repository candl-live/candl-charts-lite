// The demo page: a chart of demo/sample-ohlcv.json, or with ?live a made-up market
// that ticks every second. ?theme=dark or ?theme=light picks the theme.
import { init } from 'candl-charts-lite'

// The theme: ?theme=dark or ?theme=light, else the system's.
const asked = new URLSearchParams(location.search).get('theme')
const theme = asked === 'dark' || asked === 'light' ? asked : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
document.documentElement.dataset.theme = theme

const chart = init('chart', {
  theme,

  // The legend at the top left: one switch for each part.
  legend: {
    show: true,
    symbol: true,
    period: true,
    exchange: true,
    open: true,
    high: true,
    low: true,
    close: true,
    change: true,
    volume: true,
    indicators: true,       // each indicator's row: under the values, or at the top of its pane
    indicatorInputs: true,  // 'RSI 14 close' rather than 'RSI'
    indicatorValues: true,
  },

  // The crosshair: its lines and its labels (its colours and line style are in styles).
  crosshair: {
    show: true,
    horizontalLine: true,
    verticalLine: true,
    priceLabel: true,
    timeLabel: true,
  },

  // Hold the mouse on a bar for its details in a card.
  barDetails: true,

  // The hover buttons: show is 'hover', 'always' or 'never'; buttons in the order given.
  controls: {
    main: { show: 'hover', buttons: ['zoomOut', 'zoomIn', 'scrollLeft', 'scrollRight', 'reset'] },
    pane: { show: 'hover', buttons: ['moveUp', 'moveDown', 'remove', 'collapse', 'maximize'] },
    indicator: { show: 'hover', buttons: ['visibility', 'remove'] },
    priceAxis: { show: 'hover', buttons: ['auto', 'log'] },  // also 'percent'
  },

  // The drawing tools.
  drawings: {
    toolbar: true,       // the sidebar down the left edge
    magnet: 'weak',     // 'off', 'weak' or 'strong'
    keyboard: true,     // Escape, Delete, Enter, Ctrl/Cmd+Z and +Shift+Z (or +Y) while the chart has focus
    tools: [
      'trend-line', 'parallel-channel', 'vertical-line', 'horizontal-line', 'ray', 'extended-line', 'horizontal-ray', 'info-line', 'cross-line', 'trend-angle', 'disjoint-channel', 'flat-channel', 'regression-channel', 'pitchfork', 'schiff-pitchfork', 'modified-schiff-pitchfork', 'inside-pitchfork',
      'fibonacci-retracement', 'fibonacci-extension', 'fibonacci-time-zones', 'gann-fan', 'gann-box', 'fibonacci-speed-fan', 'fibonacci-channel', 'fibonacci-circle', 'fibonacci-time-extension', 'fibonacci-wedge',
      'elliott-impulse', 'elliott-corrective', 'elliott-triangle', 'elliott-double-combo', 'elliott-triple-combo', 'abcd-pattern', 'xabcd-pattern', 'cypher-pattern', 'head-and-shoulders', 'three-drives', 'triangle-pattern',
      'long-position', 'short-position', 'price-range', 'date-range', 'date-price-range', 'sigma-tape', 'forecast', 'bars-pattern', 'ghost-feed',
      'anchored-vwap', 'smart-level', 'volume-xray',
      'rectangle', 'rotated-rectangle', 'ellipse', 'circle', 'triangle', 'arc', 'curve', 'polyline', 'arrow-line', 'brush',
      'price-label', 'arrow-marker-up', 'arrow-marker-down',
    ],
    onToolChange: (tool) => {},  // a tool was armed, or went back to null after a drawing
    onChange: () => {},          // the drawings changed: a good moment to save chart.exportDrawings()
  },

  // How the chart looks. A colour of null follows the theme; getDefaultStyles(theme) has every colour written out.
  styles: {
    grid: {
      show: true,
      horizontal: { show: true, color: null, style: 'dotted' },
      vertical: { show: true, color: null, style: 'dotted' },
    },
    candle: {
      type: 'candles',
      bar: {
        compareRule: 'current_open',  // or 'previous_close'
        upColor: null,
        downColor: null,
        upBorderColor: null,          // null: the body's colour
        downBorderColor: null,
        upWickColor: null,
        downWickColor: null,
        showBody: true,
        showBorder: true,
        showWick: true,
        thin: true,                   // 1 px OHLC bars
      },
      area: {                         // Line, Area and Step charts
        lineSize: 2,
        lineColor: null,
        backgroundColor: [{ offset: 0, color: null }, { offset: 1, color: null }],
      },
      priceMark: {
        show: true,
        high: { show: false },
        low: { show: false },
        highLowLines: false,
        last: {
          show: true,
          line: { show: true, style: 'dotted', size: 1, color: null },
          text: { show: true },
          countdown: false,           // the time left in the current bar
        },
      },
    },
    indicator: { lastValueMark: { show: true } },
    xAxis: { tickText: { color: null, size: 11 }, axisLine: { color: null } },
    yAxis: { tickText: { color: null, size: 11 }, axisLine: { color: null } },
    separator: { color: null },
    crosshair: {
      horizontal: { line: { style: 'dashed', size: 1, color: null } },
      vertical: { line: { style: 'dashed', size: 1, color: null } },
    },
    background: { color: null, gradientTo: null },
    watermark: {
      show: false,
      text: '',
      symbol: true,
      period: true,
      color: null,
      opacity: 0.12,
      size: 'medium',      // 'small', 'medium' or 'large'
      position: 'center',  // 'center', 'top-left', 'top-right', 'bottom-left' or 'bottom-right'
    },
    margins: { top: 7, bottom: 7, right: 4 },
    timezone: 'Etc/UTC',   // or 'local', or an IANA zone such as 'Europe/London'
    dateFormat: "dd MMM 'yy",
    hour12: false,
  },
})
window.chart = chart
const params = new URLSearchParams(location.search)

if (params.has('live')) {
  // ?live: a made-up market on 1-minute bars that ticks every second.
  chart.setSymbol({ ticker: 'LIVE-DEMO', exchange: 'Demo Exchange' })
  chart.setPeriod({ span: 1, type: 'minute' })
  chart.setStyles({ candle: { priceMark: { last: { countdown: true } } } })
  chart.setDataLoader(liveLoader(11349.5))
} else {
  chart.setSymbol({ ticker: 'TestSymbol', exchange: 'Demo Exchange' })
  chart.setPeriod({ span: 1, type: 'day' })
  // 978 daily bars, from demo/sample-ohlcv.json.
  const bars = await fetch('./sample-ohlcv.json').then((response) => response.json())
  chart.setDataLoader({
    getBars: ({ callback }) => callback(bars)
  })
}

/** A data loader for a made-up market: minute bars on a random walk, history on request, a tick every second. */
function liveLoader(lastPrice) {
  const MINUTE = 60_000
  const step = (price) => price * (1 + (Math.random() - 0.5) * 0.0016)
  const round = (price) => Math.round(price * 100) / 100
  const bar = (timestamp, open) => {
    let high = open, low = open, close = open
    for (let i = 0; i < 6; i++) {
      close = step(close)
      high = Math.max(high, close)
      low = Math.min(low, close)
    }
    return { timestamp, open: round(open), high: round(high), low: round(low), close: round(close), volume: Math.round(20 + Math.random() * 180) }
  }
  /** `count` bars ending just before `end`, finishing near `closeAt`. */
  const history = (end, count, closeAt) => {
    const bars = []
    let price = closeAt
    for (let i = 1; i <= count; i++) {
      const open = step(step(price))
      const made = bar(end - i * MINUTE, open)
      made.close = round(price)
      made.high = Math.max(made.high, made.close)
      made.low = Math.min(made.low, made.close)
      bars.unshift(made)
      price = open
    }
    return bars
  }

  let current = null
  /** The oldest bar's open: older bars end there, so the history joins up. */
  let oldestOpen = lastPrice
  let timer = null
  return {
    getBars: ({ type, timestamp, callback }) => {
      if (type === 'init') {
        const now = Math.floor(Date.now() / MINUTE) * MINUTE
        const past = history(now, 500, lastPrice)
        oldestOpen = past[0].open
        current = { timestamp: now, open: lastPrice, high: lastPrice, low: lastPrice, close: lastPrice, volume: 0 }
        callback([...past, current], true)
      } else if (type === 'backward') {
        // Older bars as the chart scrolls back: 500 more each time, a day's worth at most.
        const older = history(timestamp, 500, oldestOpen)
        oldestOpen = older[0].open
        callback(older, older[0].timestamp > Date.now() - 2 * 24 * 60 * MINUTE)
      } else {
        callback([])
      }
    },
    subscribeBar: ({ callback }) => {
      timer = setInterval(() => {
        const minute = Math.floor(Date.now() / MINUTE) * MINUTE
        if (minute > current.timestamp) {
          // A new minute: a new bar opens where the last one closed.
          current = { timestamp: minute, open: current.close, high: current.close, low: current.close, close: current.close, volume: 0 }
        }
        const close = round(step(current.close))
        current = { ...current, close, high: Math.max(current.high, close), low: Math.min(current.low, close), volume: current.volume + Math.round(Math.random() * 12) }
        callback(current)
      }, 1000)
    },
    unsubscribeBar: () => clearInterval(timer),
  }
}

chart.createIndicator('VOL')
chart.createIndicator('MA', { params: { period: 20 } })
chart.createIndicator('RSI')
// A custom indicator: the midpoint of each bar's range, averaged over 10 bars.
chart.createCustomIndicator('MID_10', (bars, { length }) => {
  const mid = bars.map((bar) => (bar.high + bar.low) / 2)
  return mid.map((_, index) => index + 1 < length ? null : mid.slice(index + 1 - length, index + 1).reduce((a, b) => a + b, 0) / length)
}, { pane: 'main', params: { length: 10 } })

setTimeout(() => { window.demoReady = true }, 500)
