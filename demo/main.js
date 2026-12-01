// The demo page: a chart of demo/sample-ohlcv.json, or with ?live a made-up market
// that ticks every second. ?theme=dark or ?theme=light picks the theme. ?workspace
// shows several charts and desktops (initWorkspace) with the same options.
import { init, initWorkspace } from 'candl-charts-lite'

// The theme: ?theme=dark or ?theme=light, else the system's.
const asked = new URLSearchParams(location.search).get('theme')
const theme = asked === 'dark' || asked === 'light' ? asked : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
document.documentElement.dataset.theme = theme

const params = new URLSearchParams(location.search)
const live = params.has('live')
const workspace = params.has('workspace')

const SAMPLE_LOGO = logo('#7c3aed', 'T')
const LIVE_LOGO = logo('#0e9f6e', 'L')

const options = {
  theme,

  // The bar along the top: the market (its logo and ticker; a press calls onSymbolClick), the time frame menu with the
  // periods the data loader below can answer, the chart type menu, the indicator menu, then a picture of the chart
  // (save, copy or open it) and full screen. 'theme' puts the light/dark switch here too.
  topBar: {
    items: ['symbol', 'periods', 'chartType', 'indicators', 'spacer', 'screenshot', 'fullscreen'],
    periods: live
      ? [{ span: 1, type: 'minute' }, { span: 5, type: 'minute' }, { span: 15, type: 'minute' }, { span: 1, type: 'hour' }, { span: 4, type: 'hour' }]
      : [{ span: 1, type: 'day' }, { span: 1, type: 'week' }, { span: 1, type: 'month' }],
    // The menu's last row adds a time frame of your own: a number and a unit. The loaders below make any number of the
    // units offered here from their finest bars (the sample's days; ?live's minutes), so the row offers only those.
    customPeriod: true,
    customPeriodUnits: live ? ['minute', 'hour', 'day'] : ['day', 'week', 'month'],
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
  // answers (null leaves a button out): the sample has days, weeks and months; ?live has minutes, hours and days.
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
}
// Lengths in ms, and a Monday (5 Jan 1970, UTC) that weeks of bars count from.
const MINUTE = 60_000, HOUR = 3_600_000, DAY = 86_400_000, WEEK = 7 * DAY, MONDAY = 4 * DAY

// ?live: a made-up market on 1-minute bars that ticks every second, shown in bars of any number of minutes, hours or days.
// Else 978 daily bars, from demo/sample-ohlcv.json, joined into bars of any number of days, weeks or months.
const symbol = live
  ? { ticker: 'LIVE-DEMO', name: 'A made-up live market', exchange: 'Demo Exchange', logo: LIVE_LOGO }
  : { ticker: 'TestSymbol', name: 'Sample daily bars', exchange: 'Demo Exchange', logo: SAMPLE_LOGO }
const period = live ? { span: 1, type: 'minute' } : { span: 1, type: 'day' }
const loader = live ? liveLoader(11349.5) : sampleLoader(await fetch('./sample-ohlcv.json').then((response) => response.json()))
if (live) options.styles.candle.priceMark.last.countdown = true

/** The demo's indicators: volume, a moving average, RSI, and one of its own. */
function addIndicators(chart) {
  chart.createIndicator('VOL')
  chart.createIndicator('MA', { params: { period: 20 } })
  chart.createIndicator('RSI')
  // A custom indicator: the midpoint of each bar's range, averaged over 10 bars.
  chart.createCustomIndicator('MID_10', (bars, { length }) => {
    const mid = bars.map((bar) => (bar.high + bar.low) / 2)
    return mid.map((_, index) => index + 1 < length ? null : mid.slice(index + 1 - length, index + 1).reduce((a, b) => a + b, 0) / length)
  }, { pane: 'main', params: { length: 10 } })
}

if (workspace) {
  // ?workspace: several charts in a layout, and desktops of them. The top bar gets the layout button and the desktops
  // menu at its right; one top bar, sidebar, bottom bar and right bar act on the active chart (a press on a chart makes
  // it active). Every chart asks the one data loader for its own symbol and period. The desktops are kept in this
  // browser under their own key; a first visit starts with two charts side by side, the first with the indicators.
  // Each data source its own desktops: the sample's daily bars and ?live's minutes answer different periods.
  const key = live ? 'candl-charts-demo.workspace.live.v1' : 'candl-charts-demo.workspace.v1'
  let firstVisit = true
  try {
    firstVisit = !localStorage.getItem(key)
  } catch {}
  const ws = await initWorkspace('chart', {
    ...options,
    symbol,
    period,
    dataLoader: loader,
    layout: '2h',
    sync: { crosshair: true },
    layoutMenu: true,
    desktopMenu: true,
    desktops: { storage: 'local', key, onChange: (state) => console.log('desktops:', state.desktops.map((desktop) => desktop.name)) },
  })
  if (firstVisit) addIndicators(ws.charts()[0])
  ws.on('activeChartChange', ({ chart }) => (window.chart = chart))
  window.ws = ws
  window.chart = ws.activeChart()
} else {
  const chart = init('chart', options)
  window.chart = chart
  chart.setSymbol(symbol)
  chart.setPeriod(period)
  chart.setDataLoader(loader)
  addIndicators(chart)
}

/** The sample's daily bars as bars of any number of days, weeks or months (each made once, then kept). */
function sampleLoader(daily) {
  // The sample's bars open at 16:00 UTC: N-day bars do too. Weeks open on Monday and months on the 1st, at 00:00 UTC.
  const dayAt = daily.length ? daily[0].timestamp % DAY : 0
  const made = new Map()
  return {
    getBars: ({ period, callback }) => {
      if (period.type !== 'day' && period.type !== 'week' && period.type !== 'month') {
        console.warn(`demo: the sample has daily bars, so no ${period.span} ${period.type} bars`)
        return callback([], false)
      }
      const key = `${period.span} ${period.type}`
      if (!made.has(key)) made.set(key, period.span === 1 && period.type === 'day' ? daily : aggregate(daily, bucketOf(period, dayAt).start))
      callback(made.get(key), false)
    },
  }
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

/** A period's length in ms (minutes, hours, days and weeks), or 0 for one of no fixed length. */
function periodLength(period) {
  return ({ minute: MINUTE, hour: HOUR, day: DAY, week: WEEK }[period.type] ?? 0) * period.span
}

/**
 * Where a bar of `period` starts: `start(time)` for the bar a time is in, `next(start)` for the one after. Minutes and
 * hours count from 1 Jan 1970 (UTC), days too at `dayAt` past midnight, weeks from a Monday, months from January 1970.
 */
function bucketOf(period, dayAt = 0) {
  if (period.type === 'month') {
    const start = (time) => {
      const day = new Date(time)
      const months = (day.getUTCFullYear() - 1970) * 12 + day.getUTCMonth()
      return Date.UTC(1970, months - (((months % period.span) + period.span) % period.span), 1)
    }
    return { start, next: (begin) => { const day = new Date(begin); return Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + period.span, 1) } }
  }
  const length = periodLength(period)
  const origin = period.type === 'week' ? MONDAY : period.type === 'day' ? dayAt : 0
  return { start: (time) => time - ((((time - origin) % length) + length) % length), next: (begin) => begin + length }
}

/**
 * A data loader for a made-up market: minute bars on a random walk, history on request, a tick every second.
 * Each period it is asked for (any number of minutes, hours or days) is the minute bars joined into bars of that length.
 */
function liveLoader(lastPrice) {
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
      bars.push(made)
      price = open
    }
    return bars.reverse()
  }

  /** Every minute bar made so far, oldest first; the last one is the live minute. */
  let minutes = []
  /** Make `count` more minutes of history before the oldest one (up to MOST in all). */
  const older = (count) => {
    const made = history(minutes[0].timestamp, Math.max(0, Math.min(count, MOST - minutes.length)), minutes[0].open)
    minutes = [...made, ...minutes]
  }
  /** The ticking of each period charts show (a workspace has several): one timer, every chart's callback, how many charts. */
  const ticking = new Map()
  const tickKey = (period) => `${period.span} ${period.type}`
  return {
    getBars: ({ type, timestamp, period, callback }) => {
      const length = period.type === 'week' ? 0 : periodLength(period)
      if (!length) {
        console.warn(`demo: the made-up market has minute bars, so no ${period.span} ${period.type} bars`)
        return callback([], false)
      }
      if (minutes.length === 0) {
        const now = Math.floor(Date.now() / MINUTE) * MINUTE
        minutes = [{ timestamp: now, open: lastPrice, high: lastPrice, low: lastPrice, close: lastPrice, volume: 0 }]
      }
      if (type === 'forward') return callback([])
      const bucket = (time) => time - (time % length)
      // 500 bars before `until` (now, or the oldest bar on the chart as it scrolls back), and the minutes they need.
      const until = type === 'backward' && timestamp ? timestamp : Infinity
      const want = bucket(Math.min(until, minutes[minutes.length - 1].timestamp + MINUTE)) - 500 * length
      if (minutes[0].timestamp > want) older(Math.ceil((minutes[0].timestamp - want) / MINUTE))
      const bars = aggregate(minutes.filter((minute) => minute.timestamp < until), bucket)
      // The oldest bar is cut short unless its first minute opens it: while there is more to make, the next page has it whole.
      const whole = minutes.length < MOST && bars.length > 0 && bars[0].timestamp !== minutes[0].timestamp ? bars.slice(1) : bars
      const page = whole.slice(-500)
      callback(page, minutes.length < MOST || whole.length > page.length)
    },
    subscribeBar: ({ period, callback }) => {
      const length = periodLength(period)
      if (!length || period.type === 'week') return
      const key = tickKey(period)
      const known = ticking.get(key)
      if (known) {
        // Another chart on this period: the same ticks (a chart ignores a callback it has unsubscribed).
        known.callbacks.push(callback)
        known.count += 1
        return
      }
      const entry = { callbacks: [callback], count: 1, timer: 0 }
      ticking.set(key, entry)
      entry.timer = setInterval(() => {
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
        let first = minutes.length - 1
        while (first > 0 && minutes[first - 1].timestamp >= start) first -= 1
        const made = aggregate(minutes.slice(first), () => start)[0]
        for (const each of entry.callbacks) each(made)
      }, 1000)
    },
    unsubscribeBar: ({ period }) => {
      const entry = ticking.get(tickKey(period))
      if (!entry || --entry.count > 0) return
      clearInterval(entry.timer)
      ticking.delete(tickKey(period))
    },
  }
}


setTimeout(() => { window.demoReady = true }, 500)
