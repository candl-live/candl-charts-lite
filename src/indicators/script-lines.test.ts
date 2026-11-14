import { describe, expect, it } from 'vitest'
import { lineCountOf, lineNumbersMarkup, offsetOfPosition } from './script-lines'

// The line numbers beside a script, and a mistake's place in its text.

describe('lineNumbersMarkup', () => {
  it('is one block a line, numbered from 1', () => {
    expect(lineNumbersMarkup(3, null)).toBe(
      '<span class="code-line-number">1</span><span class="code-line-number">2</span><span class="code-line-number">3</span>',
    )
  })

  it('marks the line of a mistake and only that one', () => {
    const markup = lineNumbersMarkup(4, 3)
    expect(markup.match(/is-error/g)).toHaveLength(1)
    expect(markup).toContain('<span class="code-line-number is-error">3</span>')
    expect(markup).toContain('<span class="code-line-number">4</span>')
  })

  it('has nothing marked for a line that is not there', () => {
    expect(lineNumbersMarkup(2, 9)).not.toContain('is-error')
    expect(lineNumbersMarkup(2, 0)).not.toContain('is-error')
  })

  it('is a single line for an empty script', () => {
    expect(lineNumbersMarkup(lineCountOf(''), null)).toBe('<span class="code-line-number">1</span>')
  })
})

describe('offsetOfPosition', () => {
  const text = 'plot(close)\nconst x = 1\n\nplot(open)'

  it('finds a line and column, both 1-based', () => {
    expect(offsetOfPosition(text, 1, 1)).toBe(0)
    expect(offsetOfPosition(text, 1, 6)).toBe(5)
    expect(offsetOfPosition(text, 2, 1)).toBe(text.indexOf('const'))
    expect(offsetOfPosition(text, 2, 7)).toBe(text.indexOf('x ='))
    expect(offsetOfPosition(text, 4, 6)).toBe(text.lastIndexOf('open'))
  })

  it('stops at the end of a line that is shorter than the column', () => {
    expect(offsetOfPosition(text, 1, 99)).toBe('plot(close)'.length)
    // The empty third line: its start is its end.
    expect(offsetOfPosition(text, 3, 5)).toBe(text.indexOf('\n\n') + 1)
  })

  it('is the end of the text for a line past the last', () => {
    expect(offsetOfPosition(text, 9, 1)).toBe(text.length)
  })

  it('takes a column below 1 as the start of the line', () => {
    expect(offsetOfPosition(text, 2, 0)).toBe(text.indexOf('const'))
    expect(offsetOfPosition(text, 2, -4)).toBe(text.indexOf('const'))
  })

  it('works on an empty script', () => {
    expect(offsetOfPosition('', 1, 1)).toBe(0)
    expect(offsetOfPosition('', 3, 3)).toBe(0)
  })
})
