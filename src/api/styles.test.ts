import { describe, expect, it, vi } from 'vitest'
import { applyStyles, initialSettings, stylesOf } from './styles'

const start = initialSettings()

describe('setStyles', () => {
  it('takes a style object in the usual shape, and leaves what it does not mention', () => {
    const { settings, type, unsupported } = applyStyles(start, 'candles', {
      grid: { horizontal: { show: true, color: '#EDEDED', style: 'dashed' }, vertical: { show: false } },
      candle: {
        type: 'area',
        bar: { compareRule: 'previous_close', upColor: '#2DC08E', downColor: '#F92855', upWickColor: '#2DC08E' },
        area: { lineSize: 2, lineColor: '#1677FF', backgroundColor: [{ offset: 0, color: 'rgba(33, 150, 243, 0.01)' }, { offset: 1, color: 'rgba(33, 150, 243, 0.2)' }] },
        priceMark: { high: { show: false }, last: { line: { style: 'dashed', size: 1 } } },
      },
      yAxis: { tickText: { color: '#D9D9D9', size: 12 } },
      separator: { color: '#888888' },
      crosshair: { horizontal: { line: { style: 'dashed', color: '#888888' } } },
    })
    expect(unsupported).toEqual([])
    expect(type).toBe('area')
    expect(settings).toMatchObject({
      gridHorizontal: true, gridHorizontalColor: '#EDEDED', gridHorizontalStyle: 'dashed', gridVertical: false,
      colorBarsOnPrevClose: true, upColor: '#2DC08E', downColor: '#F92855', wickUpColor: '#2DC08E',
      lineWidth: 2, accent: '#1677FF', areaBottomColor: 'rgba(33, 150, 243, 0.01)', areaTopColor: 'rgba(33, 150, 243, 0.2)',
      highLowLabels: false, lastPriceLineStyle: 'dashed', lastPriceLineWidth: 1,
      textColor: '#D9D9D9', scaleTextSize: 12, paneSeparatorColor: '#888888',
      crosshairStyle: 'dashed', crosshairColor: '#888888',
    })
    expect(settings.candleBody).toBe(start.candleBody)
    expect(settings.timezone).toBe(start.timezone)
  })

  it('reads back as it was given', () => {
    const { settings, type } = applyStyles(start, 'candles', { candle: { type: 'bars', bar: { upColor: '#00ff00' } }, background: { color: '#101010', gradientTo: '#202020' } })
    const styles = stylesOf(settings, type)
    expect(styles.candle.type).toBe('bars')
    expect(styles.candle.bar.upColor).toBe('#00ff00')
    expect(styles.background).toEqual({ color: '#101010', gradientTo: '#202020' })
  })

  it('accepts the other common names for chart types', () => {
    expect(applyStyles(start, 'line', { candle: { type: 'candle_solid' as never } }).type).toBe('candles')
    expect(applyStyles(start, 'line', { candle: { type: 'ohlc' as never } }).type).toBe('bars')
  })

  it('names the styles it does not have, and applies the rest', () => {
    const { settings, unsupported } = applyStyles(start, 'candles', {
      grid: { horizontal: { size: 1, dashedValue: [2, 2], color: '#111111' } },
      candle: { tooltip: { showRule: 'always' } },
      overlay: { line: { color: '#1677FF' } },
    } as never)
    expect(unsupported.sort()).toEqual(['candle.tooltip.showRule', 'grid.horizontal.dashedValue', 'grid.horizontal.size', 'overlay.line.color'])
    expect(settings.gridHorizontalColor).toBe('#111111')
  })

  it('keeps the current value, with a warning, for one it cannot use', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const first = applyStyles(start, 'candles', { candle: { bar: { upColor: '#00ff00' } } }).settings
    const { settings, type } = applyStyles(first, 'candles', { candle: { type: 'triangles' as never, bar: { upColor: 'not a colour' } } })
    expect(settings.upColor).toBe('#00ff00')
    expect(type).toBe('candles')
    expect(warn).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })

  it('priceMark.show false hides every price mark', () => {
    const { settings } = applyStyles(start, 'candles', { candle: { priceMark: { show: false } } })
    expect([settings.highLowLabels, settings.highLowLines, settings.lastValueLabel, settings.lastPriceLine]).toEqual([false, false, false, false])
  })
})

describe('the light and dark defaults', () => {
  it('write out every theme colour, and differ where the themes do', async () => {
    const { defaultStyles } = await import('./styles')
    const light = defaultStyles('light')
    const dark = defaultStyles('dark')
    expect(light.background.color).toBe('#FFFFFF')
    expect(dark.background.color).toBe('#0F0F0F')
    expect(light.candle.bar.upColor).toBe('#089981')
    expect(light.candle.area.backgroundColor[1].color).toBe('rgba(124, 58, 237, 0.38)')
    const nulls = (styles: object): string[] => Object.entries(styles).flatMap(([key, value]) =>
      value === null ? [key] : typeof value === 'object' && !Array.isArray(value) ? nulls(value).map((inner) => `${key}.${inner}`) : [])
    expect(nulls(light)).toEqual(['candle.priceMark.last.line.color', 'background.gradientTo'])
    expect(nulls(dark)).toEqual(['candle.priceMark.last.line.color', 'background.gradientTo'])
  })

  it('apply cleanly through setStyles, and read back the same', async () => {
    const { defaultStyles } = await import('./styles')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    for (const theme of ['light', 'dark'] as const) {
      const given = defaultStyles(theme)
      const { settings, type, unsupported } = applyStyles(start, 'candles', given)
      expect(unsupported).toEqual([])
      expect(stylesOf(settings, type)).toEqual(given)
    }
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })
})
