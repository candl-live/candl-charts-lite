// The demo page: a chart of demo/sample-ohlcv.json, or with ?live a made-up market
// that ticks every second. ?theme=dark or ?theme=light picks the theme.
import { getSupportedDrawingTools, init } from 'candl-charts'

// The theme: ?theme=dark or ?theme=light, else the system's.
const asked = new URLSearchParams(location.search).get('theme')
const theme = asked === 'dark' || asked === 'light' ? asked : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
document.documentElement.dataset.theme = theme

const toolPicker = document.getElementById('tool')
const chart = init('chart', {
  theme,
  // The picker follows the chart: back to the pointer once a drawing is placed.
  drawings: { magnet: 'weak', onToolChange: (tool) => { toolPicker.value = tool ?? '' } },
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

// The drawing picker: every tool, by group.
const groups = new Map()
for (const tool of getSupportedDrawingTools()) {
  if (!groups.has(tool.group)) groups.set(tool.group, [])
  groups.get(tool.group).push(tool)
}
for (const [group, tools] of groups) {
  const optgroup = document.createElement('optgroup')
  optgroup.label = group[0].toUpperCase() + group.slice(1)
  for (const tool of tools) optgroup.append(new Option(tool.title, tool.name))
  toolPicker.append(optgroup)
}
toolPicker.addEventListener('change', () => {
  chart.setDrawingTool(toolPicker.value || null)
  document.getElementById('chart').focus()
})
document.getElementById('clear').addEventListener('click', () => chart.clearDrawings())
