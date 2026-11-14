import { describe, expect, it } from 'vitest'
import {
  applyStyles, changedStyles, displayFrom, levelFillKey, levelKey, opacityOf, plotKeys, plotTitle, scriptPlotType, styleRows,
  stylesFrom, withOpacity, type StyledParts,
} from './style'
import type { IndicatorOutput } from './types'

// a copy's Style tab, applied to a fresh run each time it's drawn.

const line = (name: string, values: (number | null)[], extra: Partial<IndicatorOutput> = {}): IndicatorOutput => ({ name, values, color: '#7E57C2', ...extra })

/** RSI as its script draws it: a line, a fill, its three levels and the band between them. */
function rsiParts(): StyledParts {
  return {
    outputs: [
      line('rsi', [50, 55, 60]),
      line('overbought fill', [null, null, 72], { style: 'fill', fillTo: [null, null, 70], color: '#4CAF50', fillOpacity: 0.25 }),
      line('rsi-based ma', [48, 50, 52], { color: '#FFEB3B' }),
    ],
    levels: [
      { value: 70, name: 'Upper Band', color: '#787B86', dash: 'dashed' },
      { value: 50, name: 'Middle Band', color: '#787B8680', dash: 'dashed' },
      { value: 30, name: 'Lower Band', color: '#787B86', dash: 'dashed' },
    ],
    levelFills: [{ from: 70, to: 30, color: '#7E57C2', opacity: 0.1 }],
  }
}

describe('keys', () => {
  it('keys each plot by its name, a name used again by its count', () => {
    expect(plotKeys([{ name: 'up' }, { name: 'down' }, { name: 'up' }])).toEqual(['plot:up', 'plot:down', 'plot:up#2'])
    expect(levelKey(0)).toBe('level:0')
    expect(levelFillKey(2)).toBe('levelfill:2')
  })
})

describe('plot types', () => {
  it('reads a line with a gap as "with breaks", as it is drawn', () => {
    expect(scriptPlotType(line('a', [1, 2, 3]))).toBe('line')
    expect(scriptPlotType(line('a', [1, null, 3]))).toBe('line-breaks')
    expect(scriptPlotType(line('a', [null, 1, 2]))).toBe('line')
    expect(scriptPlotType(line('a', [1, 2], { style: 'stepline' }))).toBe('stepline')
    expect(scriptPlotType(line('a', [1, 2], { style: 'histogram' }))).toBe('histogram')
    expect(scriptPlotType(line('a', [1, 2], { style: 'fill' }))).toBeNull()
    expect(scriptPlotType(line('a', [1, 2], { style: 'barcolor' }))).toBeNull()
  })
})

describe('applying a style', () => {
  it('leaves a run with no style as it is', () => {
    const parts = rsiParts()
    expect(applyStyles(parts, undefined)).toBe(parts)
    expect(applyStyles(parts, {})).toBe(parts)
  })

  it('recolours a line, with its opacity, width and dash', () => {
    const { outputs } = applyStyles(rsiParts(), { 'plot:rsi': { color: 'hsl(0 100% 50%)', opacity: 0.5, lineWidth: 3, lineStyle: 'dotted' } })
    expect(outputs[0]).toMatchObject({ color: 'rgba(255, 0, 0, 0.5)', lineWidth: 3, lineStyle: 'dotted' })
    // The others are as the script drew them.
    expect(outputs[2].color).toBe('#FFEB3B')
  })

  it('keeps a colour\'s own opacity when only the colour changes', () => {
    const { levels } = applyStyles(rsiParts(), { 'level:1': { color: '#ffffff' } })
    expect(levels[1].color).toBe('rgba(255, 255, 255, 0.502)')
  })

  it('draws a plot as the type picked', () => {
    const styled = (type: Parameters<typeof applyStyles>[1]) => applyStyles(rsiParts(), type).outputs[0]
    expect(styled({ 'plot:rsi': { plotType: 'line' } })).toMatchObject({ style: 'line', bridgeGaps: true })
    expect(styled({ 'plot:rsi': { plotType: 'line-breaks' } }).bridgeGaps).toBeUndefined()
    expect(styled({ 'plot:rsi': { plotType: 'stepline-diamonds' } })).toMatchObject({ style: 'stepline', diamonds: true })
    expect(styled({ 'plot:rsi': { plotType: 'area' } })).toMatchObject({ style: 'area', bridgeGaps: true })
    expect(styled({ 'plot:rsi': { plotType: 'histogram' } }).style).toBe('histogram')
    expect(styled({ 'plot:rsi': { priceLine: true } }).priceLine).toBe(true)
  })

  it('leaves out what is hidden: a plot, a level and a level\'s fill', () => {
    const styled = applyStyles(rsiParts(), { 'plot:rsi': { hidden: true }, 'level:1': { hidden: true }, 'levelfill:0': { hidden: true } })
    expect(styled.outputs.map((output) => output.name)).toEqual(['overbought fill', 'rsi-based ma'])
    expect(styled.levels.map((level) => level.value)).toEqual([70, 30])
    expect(styled.levelFills).toEqual([])
  })

  it('a fill between plots takes its colour solid, and its opacity as the fill\'s', () => {
    const fill = applyStyles(rsiParts(), { 'plot:overbought fill': { color: '#ff0000', opacity: 0.4 } }).outputs[1]
    expect(fill).toMatchObject({ color: 'rgb(255, 0, 0)', fillOpacity: 0.4 })
  })

  it('a histogram\'s colours above and below zero, which win over its own bar by bar', () => {
    const histogram = line('histogram', [1, -1], { style: 'histogram', signed: true, color: '#26A69A', colors: ['#26A69A', '#FFCDD2'] })
    const styled = applyStyles({ outputs: [histogram], levels: [], levelFills: [] }, { 'plot:histogram': { upColor: '#00ff00', downColor: '#ff0000' } }).outputs[0]
    expect(styled).toMatchObject({ upColor: '#00ff00', downColor: '#ff0000' })
    expect(styled.colors).toBeUndefined()
  })

  it('MACD with one side recoloured keeps the other side in the colour its row shows', () => {
    // MACD's histogram as its script and validation give it: four colours bar by
    // bar, and no up or down colour of its own (both are its one colour).
    const histogram = line('histogram', [2, 1, -1, -2], {
      style: 'histogram', signed: true, color: '#26A69A', upColor: '#26A69A', downColor: '#26A69A', colors: ['#26A69A', '#B2DFDB', '#FFCDD2', '#FF5252'],
    })
    const parts: StyledParts = { outputs: [histogram], levels: [], levelFills: [] }
    const drawn = (styles: Parameters<typeof applyStyles>[1]) => {
      const output = applyStyles(parts, styles).outputs[0]
      const [row] = styleRows(parts, styles, { id: 'macd', shortLabel: 'MACD' })
      expect(output.colors).toBeUndefined()
      // Each side draws as its swatch shows it.
      expect([output.upColor, output.downColor]).toEqual([row.upColor, row.downColor])
      return [output.upColor, output.downColor]
    }
    expect(drawn({ 'plot:histogram': { upColor: '#00ff00' } })).toEqual(['#00ff00', 'rgb(255, 82, 82)'])
    expect(drawn({ 'plot:histogram': { downColor: '#ff0000' } })).toEqual(['rgb(178, 223, 219)', '#ff0000'])
    expect(drawn({ 'plot:histogram': { upColor: '#00ff00', downColor: '#ff0000' } })).toEqual(['#00ff00', '#ff0000'])
  })

  it('moves a level, and a fill between levels follows it', () => {
    const styled = applyStyles(rsiParts(), { 'level:0': { value: 80, lineStyle: 'solid', color: '#ff0000' } })
    expect(styled.levels[0]).toMatchObject({ value: 80, dash: 'solid', color: 'rgba(255, 0, 0, 1)' })
    expect(styled.levelFills[0]).toMatchObject({ from: 80, to: 30 })
  })

  it('a level fill\'s colour and opacity', () => {
    const styled = applyStyles(rsiParts(), { 'levelfill:0': { color: 'hsl(140 90% 55%)', opacity: 0.3 } })
    expect(styled.levelFills[0]).toMatchObject({ color: 'rgb(37, 244, 106)', opacity: 0.3 })
  })

  it('a candle colouring hidden leaves the candles their own colours', () => {
    const parts: StyledParts = { outputs: [line('bar color', [null, null], { style: 'barcolor', colors: ['#f00', null] })], levels: [], levelFills: [] }
    expect(applyStyles(parts, { 'plot:bar color': { hidden: true } }).outputs).toEqual([])
  })

  it('ignores a style for a plot the script no longer draws', () => {
    const parts = rsiParts()
    expect(applyStyles(parts, { 'plot:gone': { color: '#ff0000' }, 'level:9': { hidden: true } })).toEqual(parts)
  })

  it('two copies of one indicator keep their own styles', () => {
    const first = applyStyles(rsiParts(), { 'plot:rsi': { color: '#ff0000' } })
    const second = applyStyles(rsiParts(), { 'plot:rsi': { color: '#0000ff' } })
    expect([first.outputs[0].color, second.outputs[0].color]).toEqual(['rgba(255, 0, 0, 1)', 'rgba(0, 0, 255, 1)'])
  })
})

describe('the Style tab\'s rows', () => {
  it('lists the plots in the script\'s order, then the levels, then the fill between them', () => {
    const rows = styleRows(rsiParts(), undefined, { id: 'rsi', shortLabel: 'RSI' })
    expect(rows.map((row) => [row.key, row.kind, row.title])).toEqual([
      ['plot:rsi', 'plot', 'RSI'],
      ['plot:overbought fill', 'fill', 'Overbought fill'],
      ['plot:rsi-based ma', 'plot', 'RSI-based MA'],
      ['level:0', 'level', 'Upper Band'],
      ['level:1', 'level', 'Middle Band'],
      ['level:2', 'level', 'Lower Band'],
      ['levelfill:0', 'levelFill', 'Background'],
    ])
    expect(rows[0]).toMatchObject({ shown: true, color: 'rgb(126, 87, 194)', opacity: 1, plotType: 'line', lineWidth: 1, lineStyle: 'solid', priceLine: false })
    expect(rows[1]).toMatchObject({ opacity: 0.25, plotType: null })
    expect(rows[4]).toMatchObject({ opacity: opacityOf('#787B8680'), value: 50, lineStyle: 'dashed' })
  })

  it('shows what a copy changed', () => {
    const rows = styleRows(rsiParts(), { 'plot:rsi': { hidden: true, color: '#ff0000', plotType: 'area', lineWidth: 4 }, 'level:0': { value: 75 } }, { id: 'rsi', shortLabel: 'RSI' })
    expect(rows[0]).toMatchObject({ shown: false, color: '#ff0000', plotType: 'area', lineWidth: 4 })
    expect(rows[3].value).toBe(75)
  })

  it('gives a histogram that crosses zero a colour above and one below, as it draws them', () => {
    const histogram = line('histogram', [2, 1, -1, -2], { style: 'histogram', signed: true, color: '#26A69A', colors: ['#26A69A', '#B2DFDB', '#FFCDD2', '#FF5252'] })
    const [row] = styleRows({ outputs: [histogram], levels: [], levelFills: [] }, undefined, { id: 'macd', shortLabel: 'MACD' })
    expect(row).toMatchObject({ upColor: 'rgb(178, 223, 219)', downColor: 'rgb(255, 82, 82)' })
  })
})

describe('titles', () => {
  it('reads the indicator\'s main plot by its short name, the rest as traders write them', () => {
    const rsi = { id: 'rsi', shortLabel: 'RSI' }
    expect(plotTitle('rsi', rsi)).toBe('RSI')
    expect(plotTitle('rsi-based ma', rsi)).toBe('RSI-based MA')
    expect(plotTitle('upper bollinger band', { id: 'bb', shortLabel: 'BB' })).toBe('Upper Bollinger band')
    expect(plotTitle('macd', { id: 'macd', shortLabel: 'MACD' })).toBe('MACD')
  })
})

describe('reading a style back', () => {
  it('keeps what is valid and drops the rest', () => {
    expect(stylesFrom({
      'plot:rsi': { color: '#ff0000', opacity: 0.5, lineWidth: 2, lineStyle: 'dashed', plotType: 'area', hidden: true, priceLine: false, junk: 1 },
      'level:0': { value: 75, color: 'rgba(1, 2, 3, 0.5)' },
      'not a key': { color: '#ff0000' },
      'plot:bad': { color: 'red; x', opacity: 2, lineWidth: 9, lineStyle: 'wavy', plotType: 'pie' },
    })).toEqual({
      'plot:rsi': { color: '#ff0000', opacity: 0.5, lineWidth: 2, lineStyle: 'dashed', plotType: 'area', hidden: true, priceLine: false },
      'level:0': { value: 75, color: 'rgba(1, 2, 3, 0.5)' },
    })
    expect(stylesFrom(null)).toBeUndefined()
    expect(stylesFrom([])).toBeUndefined()
  })

  it('keeps a copy\'s precision and switches only when they change anything', () => {
    expect(displayFrom({ precision: 2, scaleLabels: false, legendValues: true, legendInputs: false })).toEqual({ precision: 2, scaleLabels: false, legendInputs: false })
    expect(displayFrom({ precision: 9 })).toEqual({})
    expect(displayFrom({ precision: 1.5 })).toEqual({})
  })
})

describe('changing one row', () => {
  it('sets a field, and a field set back to undefined goes back to the script\'s', () => {
    const once = changedStyles(undefined, 'plot:rsi', (style) => { style.color = '#ff0000' })
    expect(once).toEqual({ 'plot:rsi': { color: '#ff0000' } })
    const twice = changedStyles(once, 'plot:rsi', (style) => { style.hidden = true })
    expect(twice).toEqual({ 'plot:rsi': { color: '#ff0000', hidden: true } })
    expect(changedStyles(twice, 'plot:rsi', (style) => { style.color = undefined; style.hidden = undefined })).toBeUndefined()
  })

  it('withOpacity writes any colour as rgba()', () => {
    expect(withOpacity('#7E57C2', 0.25)).toBe('rgba(126, 87, 194, 0.25)')
    expect(withOpacity('hsl(0 0% 100%)', 1)).toBe('rgba(255, 255, 255, 1)')
  })
})
