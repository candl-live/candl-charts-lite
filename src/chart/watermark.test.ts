import { describe, expect, it } from 'vitest'
import { DEFAULT_CHART_SETTINGS, sanitizeWatermark, type ChartSettings } from './themes'
import { watermarkLines } from './watermark'

// The symbol watermark's lines: "BTCUSDT, 1H", then the market's name and
// exchange, then the user's own text; each part switchable, all off by default.

const info = { symbol: 'BTCUSDT', interval: '1H', description: 'Bitcoin', exchange: 'Example Exchange' }
const settings = (patch: Partial<ChartSettings>): ChartSettings => ({ ...DEFAULT_CHART_SETTINGS, watermark: true, ...patch })

describe('watermark lines', () => {
  it('is off until turned on', () => {
    expect(watermarkLines(DEFAULT_CHART_SETTINGS, info)).toEqual([])
  })

  it('shows symbol and interval as the headline, then the description', () => {
    expect(watermarkLines(settings({}), info)).toEqual([
      { text: 'BTCUSDT, 1H', head: true },
      { text: 'Bitcoin', head: false },
    ])
  })

  it('each part can go, and the exchange and the user’s own text can come in', () => {
    expect(watermarkLines(settings({ watermarkInterval: false, watermarkExchange: true, watermarkText: '  @mychart  ' }), info)).toEqual([
      { text: 'BTCUSDT', head: true },
      { text: 'Bitcoin · Example Exchange', head: false },
      { text: '@mychart', head: false },
    ])
    expect(watermarkLines(settings({ watermarkSymbol: false, watermarkInterval: false, watermarkDescription: false }), info)).toEqual([])
  })

  it('a market without a name just leaves its line out', () => {
    expect(watermarkLines(settings({}), { ...info, description: '' })).toEqual([{ text: 'BTCUSDT, 1H', head: true }])
  })
})

describe('saved watermark settings', () => {
  it('keep what’s valid and fall back on the rest', () => {
    expect(sanitizeWatermark({ watermark: true, watermarkSize: 'huge', watermarkPosition: 'top-left', watermarkColor: 'not a colour', watermarkOpacity: 7, watermarkText: 'x'.repeat(60) })).toMatchObject({
      watermark: true,
      watermarkSize: 'medium',
      watermarkPosition: 'top-left',
      watermarkColor: null,
      watermarkOpacity: 1,
      watermarkText: 'x'.repeat(40),
    })
    expect(sanitizeWatermark({})).toMatchObject({ watermark: false, watermarkSymbol: true, watermarkExchange: false, watermarkOpacity: 0.12 })
  })
})
