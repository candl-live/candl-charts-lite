import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { INDICATORS } from '../indicators/index'
import { TOOLBAR_GROUPS } from '../drawings/toolbar-groups'
import { DRAWING_TOOLS } from '../drawings/tools'
import type { DrawingKind } from '../drawings/types'
import { DRAWING_CATALOGUE } from './drawing-catalogue'
import { INDICATOR_CATALOGUE, INDICATOR_NAMES } from './indicator-catalogue'

// The chart lists its drawing tools and built-in indicators from two small
// catalogues, so a page can ask for them without loading the tools and the
// indicator scripts. These tests keep the catalogues the same as what the
// tools and scripts say. UPDATE_CATALOGUE=1 writes them again.

const update = process.env.UPDATE_CATALOGUE === '1'

function drawingsNow() {
  const groupOf = new Map(TOOLBAR_GROUPS.flatMap((group) => group.tools.map((tool) => [tool, group.id] as const)))
  return (Object.keys(DRAWING_TOOLS) as DrawingKind[])
    // Tools typed in place need a text editor the chart doesn't have yet.
    .filter((kind) => DRAWING_TOOLS[kind].text === undefined)
    .map((kind) => ({ name: kind, title: DRAWING_TOOLS[kind].label, group: groupOf.get(kind) ?? 'other', placement: DRAWING_TOOLS[kind].placement }))
}

function indicatorsNow() {
  return INDICATORS.map((definition) => ({
    id: definition.id,
    name: INDICATOR_NAMES[definition.id] ?? definition.id.toUpperCase(),
    title: definition.label,
    pane: definition.placement === 'overlay' ? 'main' as const : 'separate' as const,
    category: definition.category ?? 'Other',
    params: Object.fromEntries(definition.params.map((param) => [param.key, param.default])),
  }))
}

function write(file: string, header: string, type: string, name: string, value: unknown): void {
  const rows = (value as unknown[]).map((entry) => `  ${JSON.stringify(entry)},`).join('\n')
  const body = `${header}\n\nexport const ${name}: ${type} = [\n${rows}\n]\n`
  fs.writeFileSync(new URL(file, import.meta.url), body)
}

describe('the catalogues', () => {
  it('list every drawing tool the chart offers, as the tools say', () => {
    const now = drawingsNow()
    if (update) {
      const current = fs.readFileSync(new URL('./drawing-catalogue.ts', import.meta.url), 'utf8')
      const header = current.slice(0, current.indexOf('export const DRAWING_CATALOGUE')).trimEnd()
      write('./drawing-catalogue.ts', header, 'readonly DrawingCatalogueEntry[]', 'DRAWING_CATALOGUE', now)
      return
    }
    expect(DRAWING_CATALOGUE).toEqual(now)
  })

  it('list every built-in indicator, its pane and its inputs, as the scripts say', () => {
    const now = indicatorsNow()
    if (update) {
      const current = fs.readFileSync(new URL('./indicator-catalogue.ts', import.meta.url), 'utf8')
      const header = current.slice(0, current.indexOf('export const INDICATOR_CATALOGUE')).trimEnd()
      write('./indicator-catalogue.ts', header, 'readonly IndicatorCatalogueEntry[]', 'INDICATOR_CATALOGUE', now)
      return
    }
    expect(INDICATOR_CATALOGUE).toEqual(now)
  })
})
