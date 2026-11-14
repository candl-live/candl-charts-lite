/**
 * Where a script called what failed, for an engine whose stack names
 * no place in the script. Safari's engine writes no file, line or column for a
 * function made from text, so an error raised inside a built-in (plotshape(5),
 * ta.sma()) has nothing pointing back at the script, unlike Chromium and
 * Firefox (script-error.ts). So, only after a run has failed with no place,
 * the page marks the script's calls (it has the parser, loaded only then) and
 * the worker runs it again that way: every call says where
 * it is as it starts and that it's done as it returns. The call still running
 * when the error comes through is the one it came from, the innermost (a
 * built-in called inside the script's own function names that line, as
 * Chromium's stack does). Nothing runs this way unless a run already failed.
 */
import type { Options } from 'acorn'
import type { ScriptPosition } from './script-error'

type Parse = (input: string, options: Options) => unknown

interface AstNode {
  type: string
  start: number
  end: number
  loc?: { start: { line: number; column: number } }
  [key: string]: unknown
}

/** A call in the script: where it starts, and what it calls when that's a plain name or a.b.c. */
export interface ScriptCall extends ScriptPosition {
  callee?: string
}

/** The script with its calls marked, for a function that takes `__candlIn(id)` and `__candlOut(entered, value)`. */
export interface TrackedScript {
  body: string
  calls: ScriptCall[]
}

export const TRACK_IN = '__candlIn'
export const TRACK_OUT = '__candlOut'

const isNode = (value: unknown): value is AstNode => !!value && typeof value === 'object' && typeof (value as AstNode).type === 'string'

/** `a`, `a.b`, `a.b.c`: the name a call is written with, when it's one. */
function calleeName(node: AstNode): string | undefined {
  if (node.type === 'Identifier') return node.name as string
  if (node.type === 'MemberExpression' && !node.computed && isNode(node.object) && isNode(node.property) && node.property.type === 'Identifier') {
    const object = calleeName(node.object)
    return object ? `${object}.${node.property.name as string}` : undefined
  }
  return undefined
}

/**
 * `source` with every call wrapped as `__candlOut(__candlIn(id), call)`, and
 * where each is (a wrap that started with `(` would join the line above it). The calls an optional chain short-circuits (`a?.b()`) are
 * left as they are: wrapping one would change what the chain does. Null when
 * the script doesn't parse.
 */
export function trackCalls(source: string, parse: Parse): TrackedScript | null {
  let ast: unknown
  try {
    ast = parse(source, { ecmaVersion: 'latest', sourceType: 'script', allowReturnOutsideFunction: true, locations: true })
  } catch {
    return null
  }
  const calls: ScriptCall[] = []
  /** Text put in at `at`: a call's opening (`open`) or its close. */
  const edits: { at: number; text: string; open: boolean; span: number; start: number }[] = []

  const visit = (node: unknown, spine: boolean): void => {
    if (Array.isArray(node)) {
      for (const item of node) visit(item, false)
      return
    }
    if (!isNode(node)) return
    if (node.type === 'ChainExpression') {
      visit(node.expression, true)
      return
    }
    if ((node.type === 'CallExpression' || node.type === 'NewExpression') && isNode(node.callee)) {
      if (!spine && node.callee.type !== 'Super' && node.loc) {
        const id = calls.length
        const callee = calleeName(node.callee)
        calls.push({ line: node.loc.start.line, column: node.loc.start.column + 1, ...(callee ? { callee } : {}) })
        const span = node.end - node.start
        edits.push({ at: node.start, text: `${TRACK_OUT}(${TRACK_IN}(${id}), `, open: true, span, start: node.start })
        edits.push({ at: node.end, text: ')', open: false, span, start: node.start })
      }
      visit(node.callee, spine)
      visit(node.arguments, false)
      return
    }
    if (node.type === 'MemberExpression') {
      visit(node.object, spine)
      visit(node.property, false)
      return
    }
    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'type' || key === 'start' || key === 'end') continue
      visit(node[key], false)
    }
  }
  visit(ast, false)

  // At one place, a call that ends there closes before one that starts there opens;
  // of calls that open together the outer opens first, of calls that close together the inner closes first.
  edits.sort((a, b) => a.at - b.at || Number(a.open) - Number(b.open) || (a.open ? b.span - a.span : b.start - a.start))
  let body = ''
  let from = 0
  for (const edit of edits) {
    body += source.slice(from, edit.at) + edit.text
    from = edit.at
  }
  body += source.slice(from)
  return { body, calls }
}

/** Keeps the calls under way: the last of them is the one an error came from. */
export function callTracker(): { enter(id: number): void; leave<T>(entered: unknown, value: T): T; innermost(): number | undefined } {
  const open: number[] = []
  return {
    enter(id) { open.push(id) },
    leave(_entered, value) {
      open.pop()
      return value
    },
    innermost: () => open[open.length - 1],
  }
}

/**
 * Runs the script with its calls marked (`body`, from trackCalls; `rerun` runs
 * what it's given as the failed run did) and says which call was under way when
 * it failed, and the error. Null when it doesn't fail again. The worker runs
 * this; the page, which has the parser, marks the calls.
 */
export function rerunTracked<Compiled>(
  body: string,
  compile: (body: string, enter: (id: number) => void, leave: (entered: unknown, value: unknown) => unknown) => Compiled,
  rerun: (compiled: Compiled) => void,
): { call: number | null; error: unknown } | null {
  const tracker = callTracker()
  let compiled: Compiled
  try {
    compiled = compile(body, tracker.enter, tracker.leave)
  } catch {
    return null
  }
  try {
    rerun(compiled)
  } catch (error) {
    return { call: tracker.innermost() ?? null, error }
  }
  return null
}

/** Both halves at once: the call of `source` a failed run came from, and the error. */
export function locateFailedCall<Compiled>(
  source: string,
  parse: Parse,
  compile: (body: string, enter: (id: number) => void, leave: (entered: unknown, value: unknown) => unknown) => Compiled,
  rerun: (compiled: Compiled) => void,
): { call: ScriptCall; error: unknown } | null {
  const tracked = trackCalls(source, parse)
  if (!tracked) return null
  const found = rerunTracked(tracked.body, compile, rerun)
  return found && found.call !== null ? { call: tracked.calls[found.call], error: found.error } : null
}
