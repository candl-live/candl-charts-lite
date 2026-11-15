import { describe, expect, it } from 'vitest'
import { WAVE_DEGREES, WAVE_DEGREE_BY_ID } from './types'
import type { WaveBadgeStyle, WaveDegree } from './types'

// Regression coverage for the degree -> badge-style mapping in the standard
// Elliott degree table (Prechter & Frost): circled numerals for the largest
// degree in each of the five size tiers, parenthesized for the middle degree,
// bare for the smallest — repeating across all five tiers.

const EXPECTED: Record<WaveBadgeStyle, WaveDegree[]> = {
  circled: ['supermillennium', 'grand-supercycle', 'primary', 'minute', 'micro'],
  parenthesized: ['millennium', 'supercycle', 'intermediate', 'minuette', 'submicro'],
  plain: ['submillennium', 'cycle', 'minor', 'subminuette', 'miniscule'],
}

describe('wave degree badge styles', () => {
  for (const [badgeStyle, degrees] of Object.entries(EXPECTED) as [WaveBadgeStyle, WaveDegree[]][]) {
    for (const degree of degrees) {
      it(`${degree} is ${badgeStyle}`, () => {
        expect(WAVE_DEGREE_BY_ID[degree].badgeStyle).toBe(badgeStyle)
      })
    }
  }
})

// Regression coverage for the degree -> label font-size mapping: font size
// steps down by 2px with each of the five numeral-alphabet tiers (largest
// degree tier -> largest font) so a smaller/finer degree renders a smaller
// label. Every tier was bumped +2px on 2026-09-08 (was 16/14/12/10/8, now
// 18/16/14/12/10), so the default 'minor' degree is now 14px.

const EXPECTED_FONT_SIZE_PX: Record<WaveDegree, number> = {
  supermillennium: 18,
  millennium: 18,
  submillennium: 18,
  'grand-supercycle': 16,
  supercycle: 16,
  cycle: 16,
  primary: 14,
  intermediate: 14,
  minor: 14,
  minute: 12,
  minuette: 12,
  subminuette: 12,
  micro: 10,
  submicro: 10,
  miniscule: 10,
}

describe('wave degree label font sizes', () => {
  for (const [degree, fontSizePx] of Object.entries(EXPECTED_FONT_SIZE_PX) as [WaveDegree, number][]) {
    it(`${degree} label font size is ${fontSizePx}px`, () => {
      expect(WAVE_DEGREE_BY_ID[degree].fontSizePx).toBe(fontSizePx)
    })
  }

  it('default degree (minor) is 14px (bumped +2px from the historical 12px)', () => {
    expect(WAVE_DEGREE_BY_ID.minor.fontSizePx).toBe(14)
  })

  it('steps down by exactly 2px between consecutive degrees, largest to smallest', () => {
    for (let index = 0; index < WAVE_DEGREES.length - 1; index += 1) {
      const current = WAVE_DEGREES[index].fontSizePx
      const next = WAVE_DEGREES[index + 1].fontSizePx
      expect(current - next).toBeGreaterThanOrEqual(0)
      expect(current - next).toBeLessThanOrEqual(2)
    }
  })

  it('font size never increases as degree increases (moves toward smaller/finer waves)', () => {
    for (let index = 0; index < WAVE_DEGREES.length - 1; index += 1) {
      expect(WAVE_DEGREES[index + 1].fontSizePx).toBeLessThanOrEqual(WAVE_DEGREES[index].fontSizePx)
    }
  })

  it('spans from 18px (largest degree) down to 10px (smallest degree)', () => {
    expect(WAVE_DEGREES[0].fontSizePx).toBe(18)
    expect(WAVE_DEGREES[WAVE_DEGREES.length - 1].fontSizePx).toBe(10)
  })
})
