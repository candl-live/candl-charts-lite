// What the script editor shows and does to its text, apart from the page: the line numbers (the line with a mistake
// marked), the coloured copy under the text, where a mistake's line sits, and Tab, Shift+Tab and Enter on the text.
import { highlightScript } from '../../indicators/highlight'
import { lineCountOf, lineNumbersMarkup, offsetOfPosition } from '../../indicators/script-lines'

export { highlightScript, lineCountOf, lineNumbersMarkup, offsetOfPosition }

/** One step of indent: two spaces, as candl.live's editor writes. */
export const INDENT = '  '

/** What the editor's state says about a mistake: which line to mark (null for none), kept within the text's lines. */
export function markedLine(status: { state: string; line?: number }, source: string): number | null {
  if (status.state !== 'error' || status.line === undefined || !Number.isFinite(status.line)) return null
  return Math.max(1, Math.min(Math.floor(status.line), lineCountOf(source)))
}

/** How far down the text a line starts, in CSS pixels, less how far the text is scrolled. */
export const lineTop = (line: number, lineHeight: number, paddingTop: number, scrollTop = 0): number => paddingTop + (line - 1) * lineHeight - scrollTop

export interface Edit {
  text: string
  start: number
  end: number
}

/** Where the line holding `offset` starts. */
const lineStart = (text: string, offset: number): number => text.lastIndexOf('\n', offset - 1) + 1

/**
 * Tab (or Shift+Tab) on the text. With nothing selected, Tab puts an indent at the caret; with a selection over
 * several lines, each line moves in by one. Shift+Tab takes up to one indent off the start of each line selected (or
 * the caret's line). The selection keeps covering the same text.
 */
export function indent(text: string, start: number, end: number, outdent: boolean): Edit {
  const from = lineStart(text, start)
  const multi = text.slice(start, end).includes('\n')
  if (!outdent && !multi) return { text: text.slice(0, start) + INDENT + text.slice(end), start: start + INDENT.length, end: start + INDENT.length }
  // Whole lines; a selection that ends at the very start of a line leaves that line alone.
  const endAt = end > start && text[end - 1] === '\n' ? end - 1 : end
  const stop = text.indexOf('\n', endAt)
  const last = stop < 0 ? text.length : stop
  const lines = text.slice(from, last).split('\n')
  let shiftStart = 0
  let shiftEnd = 0
  const changed = lines.map((line, index) => {
    if (!outdent) {
      shiftEnd += INDENT.length
      if (index === 0) shiftStart = INDENT.length
      return INDENT + line
    }
    const cut = /^ {0,2}/.exec(line)?.[0].length ?? 0
    shiftEnd -= cut
    if (index === 0) shiftStart = -Math.min(cut, start - from)
    return line.slice(cut)
  }).join('\n')
  const nextStart = Math.max(from, start + shiftStart)
  return { text: text.slice(0, from) + changed + text.slice(last), start: nextStart, end: Math.max(nextStart, end + shiftEnd) }
}

/** Enter: a new line with the indent of the line it breaks, one more after an opening bracket. */
export function newline(text: string, start: number, end: number): Edit {
  const from = lineStart(text, start)
  const lead = /^[ \t]*/.exec(text.slice(from, start))?.[0] ?? ''
  const more = /[{([]\s*$/.test(text.slice(from, start)) ? INDENT : ''
  const insert = `\n${lead}${more}`
  return { text: text.slice(0, start) + insert + text.slice(end), start: start + insert.length, end: start + insert.length }
}

/** A name no other script has: `wanted`, else it with (2), (3)… */
export function uniqueName(wanted: string, taken: readonly string[]): string {
  const names = new Set(taken)
  if (!names.has(wanted)) return wanted
  for (let n = 2; ; n += 1) if (!names.has(`${wanted} (${n})`)) return `${wanted} (${n})`
}

/** A name cut to 80 characters (counted as the eye counts them), or `fallback` when there's none. */
export const cutName = (name: string, fallback: string): string => [...name.trim()].slice(0, 80).join('') || fallback
