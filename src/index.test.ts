import { describe, expect, it } from 'vitest'
import pkg from '../package.json'
import { dispose, getDefaultStyles, getSupportedDrawingTools, getSupportedIndicators, init, version } from './index'

describe('the package, where there is no page', () => {
  it('its version is package.json\'s', () => {
    expect(version).toBe(pkg.version)
  })

  it('init gives null without a container, whatever it is handed', () => {
    expect(init('chart')).toBeNull()
    expect(init({} as never)).toBeNull()
    expect(init(null as never)).toBeNull()
  })

  it('dispose of what is not a chart does nothing', () => {
    expect(() => dispose('chart')).not.toThrow()
    expect(() => dispose({} as never)).not.toThrow()
  })

  it('lists its indicators, drawing tools and default styles', () => {
    expect(getSupportedIndicators().length).toBeGreaterThan(50)
    expect(getSupportedDrawingTools().length).toBeGreaterThan(20)
    expect(getDefaultStyles('dark').candle.type).toBe('candles')
  })
})
