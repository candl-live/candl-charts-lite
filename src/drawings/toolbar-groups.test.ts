import { describe, expect, it } from 'vitest'
import { MEASURE_AFTER, TOOLBAR_BLOCKS, TOOLBAR_GROUPS, toolbarGroupOf, visibleToolbarGroups } from './toolbar-groups'

// the toolbar's group menus sit under headings, as the usual layout
// app's do (LINES, CHANNELS, PITCHFORKS…): every tool in exactly one group
// and in exactly one section of it.

describe('the toolbar groups', () => {
  it('hold every tool once, in one group only', () => {
    const all = TOOLBAR_GROUPS.flatMap((group) => group.tools)
    expect(new Set(all).size).toBe(all.length)
    for (const group of TOOLBAR_GROUPS) expect(toolbarGroupOf(group.tools[0])?.id).toBe(group.id)
    expect(visibleToolbarGroups().map((group) => group.id)).toEqual(['pointer', 'lines', 'fibonacci', 'patterns', 'positions', 'shapes', 'annotations', 'smart'])
  })

  it('put each group’s tools under headings, each tool under exactly one', () => {
    for (const group of TOOLBAR_GROUPS) {
      const sectioned = group.sections.flatMap((section) => section.tools)
      expect([...sectioned].sort(), group.id).toEqual([...group.tools].sort())
      expect(new Set(sectioned).size, group.id).toBe(sectioned.length)
      for (const section of group.sections) {
        expect(section.tools.length, `${group.id} ${section.title}`).toBeGreaterThan(0)
        expect(section.title, group.id).toBe(section.title.toUpperCase())
      }
    }
  })

  it('Lines are split under LINES, CHANNELS and PITCHFORKS, in the usual layout’s order', () => {
    const lines = TOOLBAR_GROUPS.find((group) => group.id === 'lines')!
    expect(lines.sections).toEqual([
      { title: 'LINES', tools: ['trend-line', 'ray', 'info-line', 'extended-line', 'trend-angle', 'horizontal-line', 'horizontal-ray', 'vertical-line', 'cross-line'] },
      { title: 'CHANNELS', tools: ['parallel-channel', 'regression-channel', 'flat-channel', 'disjoint-channel'] },
      { title: 'PITCHFORKS', tools: ['pitchfork', 'schiff-pitchfork', 'modified-schiff-pitchfork', 'inside-pitchfork'] },
    ])
  })

  it('the other groups have their headings too', () => {
    const headings = Object.fromEntries(TOOLBAR_GROUPS.map((group) => [group.id, group.sections.map((section) => section.title)]))
    expect(headings).toEqual({
      pointer: ['CURSORS'],
      lines: ['LINES', 'CHANNELS', 'PITCHFORKS'],
      fibonacci: ['FIBONACCI', 'GANN'],
      patterns: ['CHART PATTERNS', 'ELLIOTT WAVES'],
      positions: ['FORECASTING', 'MEASURERS'],
      shapes: ['BRUSHES', 'ARROWS', 'SHAPES'],
      annotations: ['TEXT AND NOTES', 'ARROWS'],
      smart: ['SMART TOOLS'],
    })
  })

  it('the bar is set out in five blocks, and Measure sits with the measurers', () => {
    // A thin line above each of these: pointer | lines, Fibonacci, patterns | positions, Measure | shapes, text | an extra.
    const ids = TOOLBAR_GROUPS.map((group) => group.id)
    expect(ids.filter((id) => TOOLBAR_BLOCKS.has(id))).toEqual(['lines', 'positions', 'shapes', 'smart'])
    expect(MEASURE_AFTER).toBe('positions')
    expect(TOOLBAR_GROUPS.find((group) => group.id === MEASURE_AFTER)!.sections.map((section) => section.title)).toContain('MEASURERS')
  })

  it('each group still opens on the same first tool', () => {
    expect(TOOLBAR_GROUPS.map((group) => group.tools[0])).toEqual(['crosshair', 'trend-line', 'fibonacci-retracement', 'elliott-impulse', 'long-position', 'brush', 'text', 'anchored-vwap'])
  })
})
