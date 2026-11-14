import { describe, expect, it } from 'vitest'
import { cutText, cutUnits, wellFormed } from './text'

/** A lone surrogate anywhere in `text` (what many databases refuse). */
const lone = (text: string) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(text)

const EMOJI = '\u{1F600}'

describe('cutting text without cutting a character in half', () => {
  it('keeps pairs and drops lone surrogates', () => {
    expect(wellFormed(`a${EMOJI}b`)).toBe(`a${EMOJI}b`)
    expect(wellFormed('a\uD83Db')).toBe('ab')
    expect(wellFormed('a\uDE00b')).toBe('ab')
    expect(wellFormed('\uDE00\uD83D')).toBe('')
    expect(wellFormed(`\uD83D${EMOJI}\uDE00`)).toBe(EMOJI)
  })

  it('counts characters as code points: an emoji is one', () => {
    expect(cutText(`a${EMOJI}b`, 2)).toBe(`a${EMOJI}`)
    // The reported plot name: 59 letters and an emoji are 60 characters (61 units), all kept.
    expect(cutText(`${'x'.repeat(59)}${EMOJI}`, 60)).toBe(`${'x'.repeat(59)}${EMOJI}`)
    // One character too many: the emoji goes whole, not its second half.
    expect(cutText(`${'x'.repeat(60)}${EMOJI}`, 60)).toBe('x'.repeat(60))
    expect(cutText(EMOJI.repeat(50), 40)).toBe(EMOJI.repeat(40))
    expect(cutText('short', 40)).toBe('short')
    expect(cutText('\uD83D', 10)).toBe('')
  })

  it('cuts by units for a text box’s length, dropping a pair that would not fit whole', () => {
    expect(cutUnits(`${'x'.repeat(59)}${EMOJI}`, 60)).toBe('x'.repeat(59))
    expect(cutUnits(`${'x'.repeat(58)}${EMOJI}`, 60)).toBe(`${'x'.repeat(58)}${EMOJI}`)
    expect(cutUnits('a\uDE00', 5)).toBe('a')
  })

  it('never leaves half a character, whatever the text and the limit', () => {
    const pieces = ['a', 'é', EMOJI, '\u{20BB7}', '\uD83D', '\uDE00', ' ', '\n']
    let seed = 7
    const next = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31
    for (let round = 0; round < 2000; round += 1) {
      const text = Array.from({ length: Math.floor(next() * 30) }, () => pieces[Math.floor(next() * pieces.length)]).join('')
      const max = Math.floor(next() * 20)
      const byChars = cutText(text, max)
      const byUnits = cutUnits(text, max)
      expect(lone(byChars)).toBe(false)
      expect(lone(byUnits)).toBe(false)
      expect([...byChars].length).toBeLessThanOrEqual(max)
      expect(byUnits.length).toBeLessThanOrEqual(max)
      expect(wellFormed(text).startsWith(byChars)).toBe(true)
      expect(wellFormed(text).startsWith(byUnits)).toBe(true)
    }
  })
})
