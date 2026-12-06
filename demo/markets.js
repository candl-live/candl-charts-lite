// The demo with adapters: candl-charts-lite as the shell, its providers, markets and bars from the
// two adapter packages installed as devDependencies, in a workspace of several charts and desktops,
// each chart on its own provider and market. ?kiteServer=<url> is where the indian-markets package server runs
// (default http://127.0.0.1:8765/kite: start it with `npm run demo:kite`). ?theme=dark or ?theme=light.
// ?telemetry=off sends no usage counts from this page (see NOTICE); ?telemetry=<address> sends them there.
// A page can hand its own adapters in window.candlDemoAdapters before this script runs (the tests do).
import { initWorkspace } from 'candl-charts-lite'
import { indianMarkets } from 'candl-charts-indian-markets'
import { cryptoMarkets } from 'candl-charts-crypto-markets'

const params = new URLSearchParams(location.search)
const asked = params.get('theme')
const theme = asked === 'dark' || asked === 'light' ? asked : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
document.documentElement.dataset.theme = theme

const counts = (params.get('telemetry') ?? '').trim()
const telemetry = counts === 'off' ? false : /^https?:\/\//.test(counts) ? { endpoint: counts } : true
const kiteServer = params.get('kiteServer') || 'http://127.0.0.1:8765/kite'

const given = Array.isArray(window.candlDemoAdapters) ? window.candlDemoAdapters : null
const adapters = given ?? [cryptoMarkets({ telemetry }), indianMarkets({ telemetry, kiteServer })]

const options = {
  theme,
  adapters,
  telemetry,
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

// A new chart's first market, until one is picked in the symbol search: one the adapters passed can give (a crypto
// spot pair, looked up by its ticker, when a provider for it is among them; else none, and the chart asks for a pick).
// A desktop kept from an earlier visit with a provider that isn't passed now asks for a pick too.
const providers = adapters.flatMap((adapter) => adapter.providers.map((provider) => provider.id))
const first = window.candlDemoFirst ?? (providers.includes('binance') ? { ticker: 'BTCUSDT', provider: 'binance' } : undefined)
const period = { span: 1, type: 'hour' }

const workspace = await initWorkspace('chart', { ...options, symbol: first, period, layout: '2h', desktops: { key: 'candl-charts-lite.demo.markets.v1' } })
workspace.on('activeChartChange', ({ chart }) => (window.chart = chart))
window.workspace = workspace
window.chart = workspace.activeChart()
window.demoReady = true
