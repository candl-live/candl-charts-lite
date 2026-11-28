import { describe, expect, it } from 'vitest'
import { cutName, highlightScript, indent, lineCountOf, lineNumbersMarkup, lineTop, markedLine, newline, offsetOfPosition, uniqueName } from './model'

// The script editor's model: its line numbers, the colours under the code, where a mistake's line is, and what Tab,
// Shift+Tab and Enter do to the text.

describe('the line numbers', () => {
  it('one a line, the mistake\'s line marked', () => {
    expect(lineCountOf('a\nb\nc')).toBe(3)
    expect(lineCountOf('a\n')).toBe(2)
    expect(lineNumbersMarkup(3, 2)).toBe('<span class="code-line-number">1</span><span class="code-line-number is-error">2</span><span class="code-line-number">3</span>')
    expect(lineNumbersMarkup(2, null)).not.toContain('is-error')
  })

  it('a mistake is marked only while the status is an error, and never past the last line', () => {
    expect(markedLine({ state: 'error', line: 3 }, 'a\nb\nc\nd')).toBe(3)
    expect(markedLine({ state: 'error', line: 9 }, 'a\nb')).toBe(2)
    expect(markedLine({ state: 'error', line: 0 }, 'a\nb')).toBe(1)
    expect(markedLine({ state: 'error' }, 'a')).toBeNull()
    expect(markedLine({ state: 'ready', line: 1 }, 'a')).toBeNull()
  })

  it('the tint on a mistake\'s line sits where the line is, with the text scrolled', () => {
    expect(lineTop(3, 18, 9)).toBe(45)
    expect(lineTop(3, 18, 9, 20)).toBe(25)
  })

  it('a message puts the caret at its line and column; past the end, at the end', () => {
    const text = 'one\ntwo\nthree'
    expect(offsetOfPosition(text, 2, 2)).toBe(5)
    expect(offsetOfPosition(text, 2, 99)).toBe(7)
    expect(offsetOfPosition(text, 9, 1)).toBe(text.length)
  })
})

describe('the colours', () => {
  it('a span per token, each kind its own class, the text kept character for character', () => {
    const source = '// note\nconst n = input.int("n", "N", 5);\nif (n > 1) plot(ta.sma(close, n));'
    const html = highlightScript(source)
    expect(html).toContain('<span class="code-comment">// note</span>')
    expect(html).toContain('<span class="code-keyword">const</span>')
    expect(html).toContain('<span class="code-control">if</span>')
    expect(html).toContain('<span class="code-namespace">input</span>')
    expect(html).toContain('<span class="code-function">int</span>')
    expect(html).toContain('<span class="code-string">"n"</span>')
    expect(html).toContain('<span class="code-number">5</span>')
    expect(html).toContain('<span class="code-variable">close</span>')
    const text = html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    expect(text).toBe(source)
  })

  it('a trailing new line gets a line of its own, as in the text box; markup in the code is escaped', () => {
    expect(highlightScript('a\n').endsWith('\n ')).toBe(true)
    expect(highlightScript('"<b>"')).toBe('<span class="code-string">"&lt;b&gt;"</span>')
  })
})

describe('Tab, Shift+Tab and Enter', () => {
  it('Tab puts two spaces at the caret, over a selection on one line too', () => {
    expect(indent('ab', 1, 1, false)).toEqual({ text: 'a  b', start: 3, end: 3 })
    expect(indent('abc', 1, 2, false)).toEqual({ text: 'a  c', start: 3, end: 3 })
  })

  it('Tab over several lines moves each in by one; the selection keeps the same text', () => {
    const text = 'a\nb\nc'
    expect(indent(text, 0, 3, false)).toEqual({ text: '  a\n  b\nc', start: 2, end: 7 })
    // A selection ending at the start of a line leaves that line alone.
    expect(indent(text, 0, 2, false).text).toBe('  a\nb\nc')
  })

  it('Shift+Tab takes up to one indent off each line, the caret staying on its text', () => {
    expect(indent('    a', 4, 4, true)).toEqual({ text: '  a', start: 2, end: 2 })
    expect(indent('  a', 0, 0, true)).toEqual({ text: 'a', start: 0, end: 0 })
    expect(indent(' a\n  b\nc', 0, 7, true).text).toBe('a\nb\nc')
    expect(indent('a', 1, 1, true)).toEqual({ text: 'a', start: 1, end: 1 })
  })

  it('Enter keeps the line\'s indent, one more after an opening bracket', () => {
    expect(newline('  a', 3, 3)).toEqual({ text: '  a\n  ', start: 6, end: 6 })
    expect(newline('if (x) {', 8, 8).text).toBe('if (x) {\n  ')
    expect(newline('  plot(', 7, 7).text).toBe('  plot(\n    ')
    expect(newline('ab', 1, 2).text).toBe('a\n')
  })
})

describe('names', () => {
  it('a copy\'s name no other script has', () => {
    expect(uniqueName('A (copy)', ['A'])).toBe('A (copy)')
    expect(uniqueName('A (copy)', ['A (copy)', 'A (copy) (2)'])).toBe('A (copy) (3)')
  })

  it('cut to 80 characters as the eye counts them, or the fallback', () => {
    expect([...cutName('😀'.repeat(100), 'x')]).toHaveLength(80)
    expect(cutName('   ', 'Untitled indicator')).toBe('Untitled indicator')
  })
})
