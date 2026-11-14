/**
 * Lines of a script in its editors: the numbers down the left side
 * (the line with a mistake marked), and where a mistake's line and column are
 * in the text, for a message to put the cursor there. Shared by the desktop's
 * editor and the phone's.
 */

export { lineCountOf } from './scripting/script-error'

/** The numbers of `count` lines, each its own block, the one at `errorLine` marked. */
export function lineNumbersMarkup(count: number, errorLine: number | null): string {
  let markup = ''
  for (let line = 1; line <= count; line += 1) markup += `<span class="code-line-number${line === errorLine ? ' is-error' : ''}">${line}</span>`
  return markup
}

/**
 * The character a 1-based line and column are at in `text`: a line past the
 * last is its end, and a column past the end of its line is that line's end.
 */
export function offsetOfPosition(text: string, line: number, column: number): number {
  let start = 0
  for (let at = 1; at < line; at += 1) {
    const next = text.indexOf('\n', start)
    if (next < 0) return text.length
    start = next + 1
  }
  const end = text.indexOf('\n', start)
  const lineEnd = end < 0 ? text.length : end
  return Math.min(lineEnd, start + Math.max(0, column - 1))
}
