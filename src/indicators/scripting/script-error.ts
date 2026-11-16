/**
 * Where a script's mistake is: "Line 12, column 4: foo is not defined".
 *
 * The engine names the script it compiles (`//# sourceURL`), so the stack of an
 * error the script raises, or that something it called raises (plot(), ta.*,
 * an input), has frames of that name. The first of them is the script's own
 * line, counted in the compiled text: less the lines the engine puts above the
 * script, it's the line in the editor. A syntax error has no such frame (the
 * script never ran), so its place is found by parsing it (syntax-locate.ts).
 * Safari names no file for a function made from text, so there the error's own
 * line and column stand in (ownPosition()).
 */

/** The name a compiled script goes by in a stack. */
export const SCRIPT_FILE = 'candl-script.js'

export interface ScriptPosition {
  /** 1-based, in the script as written. */
  line: number
  /** 1-based. */
  column: number
}

/**
 * The first frame of the script's own in an error's stack: its line and column
 * in the compiled text. Engines write a frame their own way ("at eval
 * (candl-script.js:7:3)", "anonymous@candl-script.js:7:3") but all end the
 * file's name with the place.
 */
export function stackPosition(stack: string | undefined): ScriptPosition | null {
  if (typeof stack !== 'string') return null
  const frame = new RegExp(`${SCRIPT_FILE.replace('.', '\\.')}:(\\d+):(\\d+)`).exec(stack)
  return frame ? { line: Number(frame[1]), column: Number(frame[2]) } : null
}

/**
 * Where an error was made, for an engine that writes no file for a function made
 * from text (Safari's frames are "anonymous@") but puts the line and column on
 * the error itself: the place it was made. That's the script's only when the
 * nearest frame that isn't native is one of the script's, a frame with no file.
 * An error made by something the script called (plot(), ta.*) has the engine's own
 * place instead, and where the script called it isn't written anywhere.
 */
export function ownPosition(error: unknown): ScriptPosition | null {
  const { stack, line, column } = (error ?? {}) as { stack?: unknown; line?: unknown; column?: unknown }
  if (typeof stack !== 'string' || typeof line !== 'number' || !Number.isFinite(line)) return null
  for (const frame of stack.split('\n')) {
    if (/@\[native code\]$/.test(frame)) continue
    if (!/^[^@]*@$/.test(frame)) return null
    return { line, column: typeof column === 'number' && Number.isFinite(column) ? column : 1 }
  }
  return null
}

/**
 * The place in the script as written, from the place in the compiled text:
 * `offset` is how many lines the engine puts above the script. A place above
 * the script (in the wrapper) isn't the script's. One past its last line (an
 * error at its very end) reads as its last line.
 */
export function userPosition(compiled: ScriptPosition | null, offset: number, lineCount: number): ScriptPosition | null {
  if (!compiled) return null
  const line = compiled.line - offset
  if (line < 1 || !Number.isFinite(line)) return null
  return { line: Math.min(line, Math.max(1, lineCount)), column: Math.max(1, compiled.column) }
}

/** How many lines a script has. */
export function lineCountOf(source: string): number {
  let count = 1
  for (let index = source.indexOf('\n'); index >= 0; index = source.indexOf('\n', index + 1)) count += 1
  return count
}

/** "Line 12, column 4: foo is not defined". */
export function describeScriptError(reason: string, position: ScriptPosition | null): string {
  return position ? `Line ${position.line}, column ${position.column}: ${reason}` : reason
}

/** A script's failure: its message says where it is, and the place is there for the editor to mark. */
export class ScriptError extends Error {
  /** What went wrong, without the place. */
  readonly reason: string
  /** The kind of error it was: 'SyntaxError', 'ReferenceError', 'Error'… */
  readonly kind: string
  readonly line?: number
  readonly column?: number

  constructor(reason: string, kind = 'Error', position: ScriptPosition | null = null) {
    super(describeScriptError(reason, position))
    // Defined, not assigned: in a script worker Error.prototype is frozen, and assigning a name it has would throw.
    Object.defineProperty(this, 'name', { value: 'ScriptError', writable: true, enumerable: false, configurable: true })
    this.reason = reason
    this.kind = kind
    if (position) {
      this.line = position.line
      this.column = position.column
    }
  }

  /** The same failure, found at `position`. */
  at(position: ScriptPosition | null): ScriptError {
    return position ? new ScriptError(this.reason, this.kind, position) : this
  }
}
