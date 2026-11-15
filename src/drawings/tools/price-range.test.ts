import { describe, expect, it } from 'vitest'
import { A, B, boxDrawing, boxToolChecks, renderTexts } from './box-tool-test-support'
import { priceRangeTool } from './price-range'
import { times } from './test-support'

describe('price range', () => {
  boxToolChecks(priceRangeTool)

  it('reads the price change and its percentage', () => {
    // 290 → 330: +40, 40 / 290 = 13.79%.
    expect(renderTexts(priceRangeTool, boxDrawing(priceRangeTool))).toEqual(['+40.00 (+13.79%)'])
    // 330 → 290: −40, 40 / 330 = 12.12%.
    expect(renderTexts(priceRangeTool, boxDrawing(priceRangeTool, B, A))).toEqual(['−40.00 (−12.12%)'])
  })

  it('reads nothing while smaller than 4px', () => {
    expect(renderTexts(priceRangeTool, boxDrawing(priceRangeTool, A, { time: times[10], price: 292 }))).toEqual([])
  })
})
