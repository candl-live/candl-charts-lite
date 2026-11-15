import { describe, expect, it } from 'vitest'
import { icon } from './drawing-icons'
import { TOOLBAR_GROUPS } from './toolbar-groups'

// The drawing tools' icons are one family (drawing-icons.ts states its rules). These hold the rules a
// unit test can: a level or upright line sits on a half pixel, so it is one sharp row at 1px; a point
// placed on the chart is always the same ring; and no icon brings a line weight of its own. Their
// size and place in the 24 box are held in the browser, by e2e/sidebar-icons.spec.ts.

const TOOLS = TOOLBAR_GROUPS.flatMap((group) => group.tools)
const BAR = ['measure', 'magnet', 'padlock', 'padlock-open', 'bar-eye', 'bar-eye-off', 'bar-trash', 'star', 'theme-light', 'theme-dark', 'theme-midnight']

/** An icon's level (H) and upright (V) strokes that start with their own move, by the coordinate that stays put. */
function straightStrokes(markup: string): Array<{ stroke: string; fixed: number }> {
  return [...markup.matchAll(/M(-?[\d.]+) (-?[\d.]+)([HV])-?[\d.]+/g)].map((match) => ({ stroke: match[0], fixed: Number(match[3] === 'H' ? match[2] : match[1]) }))
}

describe('the drawing tools’ icons', () => {
  it('every tool and every button of the bar has one', () => {
    for (const name of [...TOOLS, ...BAR]) expect(icon(name), name).toMatch(/<svg [^>]+>.+<\/svg>/)
  })

  it('level and upright lines sit on a half pixel', () => {
    let seen = 0
    for (const name of [...TOOLS, ...BAR]) {
      for (const { stroke, fixed } of straightStrokes(icon(name))) {
        seen += 1
        expect(Math.abs(fixed % 1), `${name}: ${stroke}`).toBe(0.5)
      }
    }
    // Most icons have some: the rule is being looked at, not skipped.
    expect(seen).toBeGreaterThan(100)
  })

  it('a point placed on the chart is one ring, radius 2, open inside', () => {
    const rings = TOOLS.flatMap((name) => [...icon(name).matchAll(/<circle cx="[\d.]+" cy="[\d.]+" r="([\d.]+)"\/>/g)].map((match) => ({ name, radius: Number(match[1]) })))
    expect(rings.length).toBeGreaterThan(60)
    // Bigger rings are a tool's own shape (a circle, the Fibonacci circles), never a point.
    expect(rings.filter((ring) => ring.radius < 3 && ring.radius !== 2)).toEqual([])
  })

  it('none sets a line weight of its own', () => {
    for (const name of [...TOOLS, ...BAR]) {
      const body = icon(name).replace(/^<svg [^>]+>/, '')
      expect(body, name).not.toMatch(/stroke-width/)
    }
  })
})
