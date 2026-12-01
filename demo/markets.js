// The demo with adapters: candl-charts-lite as the shell, its providers, markets and bars from the
// two adapter packages installed as devDependencies. Open it with ?candlKey=<your CANDL_KEY> (the
// adapters check it with candl-charts' checkCandlKey). ?workspace shows several charts and desktops.
// ?kiteServer=<url> is where the indian-markets package server runs (default
// http://127.0.0.1:8765/kite: start it with `npm run demo:kite`). ?theme=dark or ?theme=light.
import { init, initWorkspace } from 'candl-charts-lite'
import { indianMarkets } from 'candl-charts-indian-markets'
import { cryptoMarkets } from 'candl-charts-crypto-markets'

const params = new URLSearchParams(location.search)
const asked = params.get('theme')
const theme = asked === 'dark' || asked === 'light' ? asked : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
document.documentElement.dataset.theme = theme

const candlKey = (params.get('candlKey') ?? '').trim()
const kiteServer = params.get('kiteServer') || 'http://127.0.0.1:8765/kite'

function note(html) {
  const element = document.getElementById('note')
  element.innerHTML = html
  element.hidden = false
  document.body.classList.add('has-note')
}

// Without a CANDL_KEY no adapter is given: the chart shows that there is no market data.
const adapters = candlKey ? [cryptoMarkets({ candlKey }), indianMarkets({ candlKey, kiteServer })] : []
if (!candlKey) note('No adapters: open this page with <code>?candlKey=&lt;your CANDL_KEY&gt;</code> to add the crypto and Indian markets.')

const options = {
  theme,
  adapters,
  topBar: {
    items: ['symbol', 'periods', 'chartType', 'indicators', 'spacer', 'screenshot', 'fullscreen'],
    periods: [
      { span: 1, type: 'minute' }, { span: 5, type: 'minute' }, { span: 15, type: 'minute' }, { span: 1, type: 'hour' },
      { span: 4, type: 'hour' }, { span: 1, type: 'day' }, { span: 1, type: 'week' },
    ],
    customPeriod: true,
  },
  indicatorMenu: { favorites: ['VOL', 'MA', 'EMA', 'RSI', 'MACD', 'BOLL'], editor: true },
  bottomBar: { goTo: true, clock: true },
  rightBar: { items: ['layers'] },
  drawings: { toolbar: true },
}

// A first market until one is picked in the symbol search: a crypto spot pair, looked up by its ticker.
const first = { ticker: 'BTCUSDT', provider: 'binance' }
const period = { span: 1, type: 'hour' }

if (params.has('workspace')) {
  const workspace = await initWorkspace('chart', { ...options, symbol: candlKey ? first : undefined, period, layout: '2h', desktops: { key: 'candl-charts-lite.demo.markets.v1' } })
  window.workspace = workspace
} else {
  const chart = init('chart', options)
  chart.setPeriod(period)
  if (candlKey) chart.setSymbol(first)
  chart.on('symbolChange', ({ symbol }) => console.log('picked', symbol.provider, symbol.ticker))
  chart.on('apiProviderKeyExpired', ({ provider, reason }) => console.log('session ended', provider, reason))
  window.chart = chart
}
