// Type check only (npm run typecheck): the adapter packages installed for the demo give what the
// chart's `adapters` option takes. Nothing here runs.
import { cryptoMarkets } from 'candl-charts-crypto-markets'
import { indianMarkets } from 'candl-charts-indian-markets'
import type { ChartAdapter, ChartOptions } from '../src/index'

const adapters: ChartAdapter[] = [cryptoMarkets({ candlKey: 'k' }), indianMarkets({ candlKey: 'k', kiteServer: 'http://127.0.0.1:8765/kite' })]
export const options: ChartOptions = { adapters }
