/**
 * Where a syntax error is. A script that doesn't parse never runs, so
 * there is no stack to read, and the browser's own message says only what it
 * found ("Unexpected token ';'"), Chrome not even where for a function made
 * from text. So the script is parsed here, as the engine will see it (the body
 * of a strict function), and the parser's error says where it stopped. It only
 * ever looks: nothing of the script is run. The parser is loaded when a script
 * has a syntax error, not before.
 */
import type { Options } from 'acorn'
import { lineCountOf, type ScriptPosition } from './script-error'

/** What the parser throws. */
interface ParseError {
  loc?: { line: number; column: number }
}

type Parse = (input: string, options: Options) => unknown

/** How many lines the engine puts above a script: its "use strict" and the block it runs in. */
const WRAPPER_LINES = 2

/**
 * The place the parser stops at in `source`, or null when it parses (the
 * browser and this parser can differ on the newest syntax: then there is no
 * place to point at).
 */
export function syntaxErrorPosition(source: string, parse: Parse): ScriptPosition | null {
  try {
    parse(`"use strict";\n{\n${source}\n}`, { ecmaVersion: 'latest', sourceType: 'script', allowReturnOutsideFunction: true, locations: true })
    return null
  } catch (error) {
    const loc = (error as ParseError).loc
    if (!loc) return null
    const line = loc.line - WRAPPER_LINES
    // Above the script (the wrapper's own lines) isn't the script's.
    if (line < 1) return null
    return { line: Math.min(line, lineCountOf(source)), column: loc.column + 1 }
  }
}

/** The place of a syntax error in `source`, parsing it with the parser loaded on the way. */
export async function locateSyntaxError(source: string): Promise<ScriptPosition | null> {
  const { parse } = await import('acorn')
  return syntaxErrorPosition(source, parse)
}
