import { describe, expect, it } from 'vitest'
import { highlightScript } from './highlight'
import { BUILTIN_SCRIPTS } from './scripts'

/** [kind, text] for each coloured token, in order. */
function tokens(source: string): Array<[string, string]> {
  const html = highlightScript(source)
  return [...html.matchAll(/<span class="code-(\w+)">([^<]*)<\/span>/g)].map(([, kind, text]) => [kind, unescape(text)])
}

function unescape(html: string): string {
  return html.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
}

/** What the highlighted copy reads as, once the colours are stripped. */
function plainText(html: string): string {
  return unescape(html.replace(/<\/?span[^>]*>/g, ''))
}

describe('script syntax colours', () => {
  it('colours a script the way VS Code does', () => {
    const source = 'const period = 20;\nconst average = ta.sma(close, period); // smooth\nplot(average, { name: "Custom MA", lineWidth: 2 })'
    expect(tokens(source)).toEqual([
      ['keyword', 'const'], ['variable', 'period'], ['number', '20'],
      ['keyword', 'const'], ['variable', 'average'], ['namespace', 'ta'], ['function', 'sma'],
      ['variable', 'close'], ['variable', 'period'], ['comment', '// smooth'],
      ['function', 'plot'], ['variable', 'average'], ['variable', 'name'], ['string', '"Custom MA"'],
      ['variable', 'lineWidth'], ['number', '2'],
    ])
  })

  it('tells control flow, constants and block comments apart', () => {
    expect(tokens('/* a\nb */ if (x > 1.5e3) return true')).toEqual([
      ['comment', '/* a\nb */'], ['control', 'if'], ['variable', 'x'], ['number', '1.5e3'],
      ['control', 'return'], ['constant', 'true'],
    ])
  })

  it('keeps names with digits whole and escapes markup', () => {
    expect(tokens('hlc3 + ohlc4')).toEqual([['variable', 'hlc3'], ['variable', 'ohlc4']])
    expect(highlightScript('a < b && "<b>"')).toBe(
      '<span class="code-variable">a</span> &lt; <span class="code-variable">b</span> &amp;&amp; <span class="code-string">"&lt;b&gt;"</span>')
  })

  it('reproduces every built-in script exactly, so the colours line up with the text', () => {
    expect(BUILTIN_SCRIPTS.length).toBeGreaterThan(100)
    for (const { id, source } of BUILTIN_SCRIPTS) {
      expect(plainText(highlightScript(source)).trimEnd(), id).toBe(source.trimEnd())
    }
  })

  it('gives a trailing newline a line of its own, as the textarea does', () => {
    expect(plainText(highlightScript('x\n'))).toBe('x\n ')
    expect(plainText(highlightScript('x\nunterminated "string'))).toBe('x\nunterminated "string')
  })
})
