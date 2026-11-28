// The demo page: a chart of demo/sample-ohlcv.json, or with ?live a made-up market
// that ticks every second. ?theme=dark or ?theme=light picks the theme.
import { init } from 'candl-charts-lite'

// The theme: ?theme=dark or ?theme=light, else the system's.
const asked = new URLSearchParams(location.search).get('theme')
const theme = asked === 'dark' || asked === 'light' ? asked : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
document.documentElement.dataset.theme = theme

const params = new URLSearchParams(location.search)
const live = params.has('live')

const SAMPLE_LOGO = logo('#7c3aed', 'T')
const LIVE_LOGO = logo('#0e9f6e', 'L')

const chart = init('chart', {
  theme,

  // The bar along the top: the market (its logo and ticker; a press calls onSymbolClick), the time frame menu with the
  // periods the data loader below can answer, the chart type menu, the indicator menu, then a picture of the chart
  // (save, copy or open it) and full screen. 'theme' puts the light/dark switch here too.
  topBar: {
    items: ['symbol', 'periods', 'chartType', 'indicators', 'spacer', 'screenshot', 'fullscreen'],
    periods: live
      ? [{ span: 1, type: 'minute' }, { span: 5, type: 'minute' }, { span: 15, type: 'minute' }, { span: 1, type: 'hour' }]
      : [{ span: 1, type: 'day' }, { span: 1, type: 'week' }, { span: 1, type: 'month' }],
    // No row for a time frame of your own: the loaders below answer only the periods listed.
    customPeriod: false,
    onSymbolClick: ({ chart }) => console.log('symbol pressed:', chart.getSymbol()?.ticker),
  },

  // The indicator menu (the top bar's Indicators button, or chart.openIndicatorMenu()): favourites first.
  indicatorMenu: {
    favorites: ['VOL', 'MA', 'EMA', 'RSI', 'MACD', 'BOLL'],
    // include: ['MA', 'RSI'],   // only these built-ins
    // exclude: ['ZIGZAG'],      // all but these
    custom: true,                // list the indicators made with createCustomIndicator
    // The Custom tab's script editor: write indicators in the script language, keep them (localStorage,
    // candl-charts.scripts.v1), add them; a legend row's { } opens an indicator's code in it.
    editor: true,
    onScriptsChange: (scripts) => console.log('saved scripts:', scripts.map((script) => script.name)),
  },

  // The bar under the chart: range buttons, Go to and the time in UTC. Each range switches to a period the loader below
  // answers (null leaves a button out): the sample has daily, weekly and monthly bars; ?live has 1m, 5m, 15m and 1h.
  bottomBar: {
    ranges: live
      ? { '1D': { span: 1, type: 'minute' }, '5D': { span: 5, type: 'minute' }, '1M': { span: 1, type: 'hour' }, '3M': { span: 1, type: 'hour' },
          '6M': null, YTD: null, '1Y': null, '5Y': null, All: { span: 1, type: 'hour' } }
      : { '1D': null, '5D': null, '1M': { span: 1, type: 'day' }, '3M': { span: 1, type: 'day' }, '6M': { span: 1, type: 'day' },
          YTD: { span: 1, type: 'day' }, '1Y': { span: 1, type: 'day' }, '5Y': { span: 1, type: 'week' }, All: { span: 1, type: 'month' } },
    goTo: true,   // the calendar: scroll to a date
    clock: true,  // the time now, in UTC
  },

  // The bar down the right edge: Layers, the drawings and indicators on the chart (open: 'layers' opens it at once).
  rightBar: { items: ['layers'], open: null },

  // The CandL logo at the bottom left, a link to candl.live.
  logo: { show: true, link: 'https://candl.live/' },

  // The right-click menus on the chart, the price axis, drawings and indicators (Settings… opens the chart settings).
  contextMenu: { chart: true, priceAxis: true, drawing: true, indicator: true, exclude: [] },

  // The bar over a selected drawing or indicator: colour, width, style, settings, lock, delete.
  selectionBar: true,

  // The API_PROVIDER_KEY picker in the top bar (the key button): a data provider and its key, kept in this browser only.
  apiProviderKey: { show: true, storage: 'local' },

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
    indicator: { show: 'hover', buttons: ['visibility', 'settings', 'source', 'remove'] },  // eye, gear, { } and ×
    priceAxis: { show: 'always', buttons: ['auto', 'log'] },  // also 'percent'
  },

  // The drawing tools.
  drawings: {
    toolbar: true,       // the sidebar down the left edge
    themeButton: true,   // the light/dark switch at its foot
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
if (live) {
  // ?live: a made-up market on 1-minute bars that ticks every second, shown in 1m, 5m, 15m or 1h bars.
  chart.setSymbol({ ticker: 'LIVE-DEMO', name: 'A made-up live market', exchange: 'Demo Exchange', logo: LIVE_LOGO })
  chart.setPeriod({ span: 1, type: 'minute' })
  chart.setStyles({ candle: { priceMark: { last: { countdown: true } } } })
  chart.setDataLoader(liveLoader(11349.5))
} else {
  chart.setSymbol({ ticker: 'TestSymbol', name: 'Sample daily bars', exchange: 'Demo Exchange', logo: SAMPLE_LOGO })
  chart.setPeriod({ span: 1, type: 'day' })
  // 978 daily bars, from demo/sample-ohlcv.json, and the same as weekly and monthly bars.
  const daily = await fetch('./sample-ohlcv.json').then((response) => response.json())
  const byPeriod = { day: daily, week: aggregate(daily, weekOf), month: aggregate(daily, monthOf) }
  chart.setDataLoader({
    getBars: ({ period, callback }) => callback(byPeriod[period.type] ?? [], false),
  })
}

/** A round logo for the top bar, as an inline SVG: any image URL works (setSymbol's `logo`). */
function logo(fill, letter) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><circle cx="10" cy="10" r="10" fill="${fill}"/><text x="10" y="14.2" text-anchor="middle" font-family="Arial,sans-serif" font-size="11" font-weight="700" fill="#fff">${letter}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

/** Bars joined into longer ones: `bucketOf` gives the start of the bar each one goes in. Oldest first, in and out. */
function aggregate(bars, bucketOf) {
  const out = []
  for (const bar of bars) {
    const timestamp = bucketOf(bar.timestamp)
    const last = out[out.length - 1]
    if (last && last.timestamp === timestamp) {
      last.high = Math.max(last.high, bar.high)
      last.low = Math.min(last.low, bar.low)
      last.close = bar.close
      last.volume = (last.volume ?? 0) + (bar.volume ?? 0)
    } else {
      out.push({ timestamp, open: bar.open, high: bar.high, low: bar.low, close: bar.close, volume: bar.volume ?? 0 })
    }
  }
  return out
}

/** The Monday (UTC) of a time's week, and the first of its month. */
function weekOf(timestamp) {
  const day = new Date(timestamp)
  const start = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate())
  return start - ((day.getUTCDay() + 6) % 7) * 86_400_000
}
function monthOf(timestamp) {
  const day = new Date(timestamp)
  return Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), 1)
}

/**
 * A data loader for a made-up market: minute bars on a random walk, history on request, a tick every second.
 * Each period it is asked for (1m, 5m, 15m, 1h) is the minute bars joined into bars of that length.
 */
function liveLoader(lastPrice) {
  const MINUTE = 60_000
  /** At most this many minutes of history, made as the chart scrolls back. */
  const MOST = 60 * 24 * 90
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
  /** `count` minute bars ending just before `end`, finishing near `closeAt`. */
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
  const lengthOf = (period) => period.span * (period.type === 'hour' ? 60 : 1) * MINUTE

  /** Every minute bar made so far, oldest first; the last one is the live minute. */
  let minutes = []
  /** Make `count` more minutes of history before the oldest one. */
  const older = (count) => {
    const made = history(minutes[0].timestamp, Math.min(count, MOST - minutes.length), minutes[0].open)
    minutes = [...made, ...minutes]
  }
  let timer = null
  return {
    getBars: ({ type, timestamp, period, callback }) => {
      const length = lengthOf(period)
      const per = length / MINUTE
      if (minutes.length === 0) {
        const now = Math.floor(Date.now() / MINUTE) * MINUTE
        minutes = [{ timestamp: now, open: lastPrice, high: lastPrice, low: lastPrice, close: lastPrice, volume: 0 }]
        older(500)
      }
      if (type === 'init') {
        if (minutes.length < 500 * per) older(500 * per - minutes.length)
        callback(aggregate(minutes, (time) => time - (time % length)).slice(-500), minutes.length < MOST)
      } else if (type === 'backward') {
        // Older bars as the chart scrolls back: 500 more each time, up to MOST minutes in all.
        if (minutes[0].timestamp >= timestamp - 500 * length) older(500 * per)
        const before = minutes.filter((minute) => minute.timestamp < timestamp)
        callback(aggregate(before, (time) => time - (time % length)).slice(-500), minutes.length < MOST)
      } else {
        callback([])
      }
    },
    subscribeBar: ({ period, callback }) => {
      const length = lengthOf(period)
      clearInterval(timer)
      timer = setInterval(() => {
        const minute = Math.floor(Date.now() / MINUTE) * MINUTE
        let current = minutes[minutes.length - 1]
        if (minute > current.timestamp) {
          // A new minute: a new bar opens where the last one closed.
          current = { timestamp: minute, open: current.close, high: current.close, low: current.close, close: current.close, volume: 0 }
          minutes.push(current)
        }
        const close = round(step(current.close))
        Object.assign(current, { close, high: Math.max(current.high, close), low: Math.min(current.low, close), volume: current.volume + Math.round(Math.random() * 12) })
        // The bar of this period the live minute is in, as it is now.
        const start = minute - (minute % length)
        callback(aggregate(minutes.filter((entry) => entry.timestamp >= start), () => start)[0])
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
