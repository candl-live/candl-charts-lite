import { parse } from 'acorn'
import { describe, expect, it } from 'vitest'
import { IMPORT_REFUSED, candlesToColumns, compileScript, runScript, scriptLineOffset } from './engine'
import { ScriptError, describeScriptError, lineCountOf, ownPosition, stackPosition, userPosition } from './script-error'
import { syntaxErrorPosition } from './syntax-locate'

// Where a script's mistake is: a run-time error's place comes from the
// script's own frame in the stack (less the lines the engine wraps around it), a
// syntax error's from parsing it.

const columns = candlesToColumns(Array.from({ length: 30 }, (_, index) => ({ time: index * 60_000, open: 10, high: 12, low: 9, close: 11 + (index % 3), volume: 5 })))

/** The error a script raises, as the worker would see it. */
function failure(source: string): { error: Error; position: ReturnType<typeof userPosition> } {
  try {
    runScript(compileScript(source), {}, columns)
  } catch (error) {
    return { error: error as Error, position: userPosition(stackPosition((error as Error).stack), scriptLineOffset(), lineCountOf(source)) }
  }
  throw new Error('the script should have failed')
}

describe('a run-time error', () => {
  it('is on the script\'s own line: an unknown name on line 7', () => {
    const bad = '  const total = c + missing'
    const { error, position } = failure(`const a = 1\nconst b = 2\n\nconst c = a + b\n// a note\n\n${bad}\nplot(close)`)
    expect(error).toBeInstanceOf(ReferenceError)
    expect(error.message).toBe('missing is not defined')
    expect(position).toEqual({ line: 7, column: bad.indexOf('missing') + 1 })
  })

  it('is on the script\'s own line when something it called raised it: a bad plotshape call on line 9', () => {
    const { error, position } = failure('const up = close > open\n\n\n\n\n\n\nplot(close)\nplotshape(5)')
    expect(error.message).toBe('plotshape() needs a series of true/false values.')
    expect(position?.line).toBe(9)
  })

  it('is on the line of a ta.* call that failed, not in the library\'s own code', () => {
    const { position } = failure('plot(close)\nta.noSuchFunction(close, 14)')
    expect(position?.line).toBe(2)
  })

  it('is on the line of an error the script throws itself', () => {
    const throwing = 'if (close.length > 3) throw new Error("too long")'
    const { error, position } = failure(`plot(close)\n\n${throwing}`)
    expect(error.message).toBe('too long')
    expect(position).toEqual({ line: 3, column: throwing.indexOf('new Error') + 1 })
  })

  it('reads the line of the first line as 1, and a long script\'s last line as its own', () => {
    expect(failure('null.x\n').position).toEqual({ line: 1, column: 6 })
    const long = `plot(close)\n${'nz(0)\n'.repeat(198)}missing`
    expect(failure(long).position?.line).toBe(200)
  })
})

describe('a script with no error', () => {
  it('has no failure to place', () => {
    expect(() => runScript(compileScript('plot(close)'), {}, columns)).not.toThrow()
  })
})

describe('the lines the engine wraps around a script', () => {
  it('are counted as this engine counts them, from a probe', () => {
    // V8: the function's header (2 lines) and the engine's "use strict" and block.
    expect(scriptLineOffset()).toBe(4)
  })

  it('are taken off the place the stack gives, and a place above the script is not the script\'s', () => {
    expect(userPosition({ line: 7, column: 3 }, 4, 20)).toEqual({ line: 3, column: 3 })
    expect(userPosition({ line: 4, column: 1 }, 4, 20)).toBeNull()
    expect(userPosition({ line: 1, column: 1 }, 4, 20)).toBeNull()
    expect(userPosition(null, 4, 20)).toBeNull()
    // One past its last line (an error at its very end) is its last line.
    expect(userPosition({ line: 30, column: 2 }, 4, 20)).toEqual({ line: 20, column: 2 })
  })
})

describe('reading a stack', () => {
  it('finds the script\'s frame in V8\'s, Firefox\'s and Safari\'s ways of writing one', () => {
    const v8 = 'ReferenceError: foo is not defined\n    at eval (candl-script.js:7:3)\n    at runScript (http://localhost:5173/src/indicators/scripting/engine.ts:300:12)'
    const firefox = 'anonymous@candl-script.js:7:3\nrunScript@http://localhost:5173/assets/worker-x.js:12:45\nhandle@http://localhost:5173/assets/worker-x.js:70:9'
    const safari = 'anonymous@candl-script.js:7:3\nrunScript@http://localhost:5173/assets/worker-x.js:12:45\nglobal code'
    for (const stack of [v8, firefox, safari]) expect(stackPosition(stack)).toEqual({ line: 7, column: 3 })
  })

  it('takes the first of the script\'s own frames, the one nearest the mistake', () => {
    expect(stackPosition('Error: x\n    at helper (candl-script.js:9:5)\n    at eval (candl-script.js:12:1)')).toEqual({ line: 9, column: 5 })
  })

  it('finds none in a stack without one, or no stack', () => {
    expect(stackPosition('Error: x\n    at runScript (engine.ts:300:12)')).toBeNull()
    expect(stackPosition(undefined)).toBeNull()
  })
})

describe('an error in an engine that names no file for the script', () => {
  const app = 'blob:null/8f1c:11:21'

  it('has the place it was made as the script\'s when the nearest frame is the script\'s', () => {
    const stack = `anonymous@\nrun@${app}\nglobal code@${app}`
    expect(ownPosition({ stack, line: 7, column: 18 })).toEqual({ line: 7, column: 18 })
    // A function the script declared is the script's too, and a frame with no name at all.
    expect(ownPosition({ stack: `f@\nanonymous@\nrun@${app}`, line: 5, column: 34 })).toEqual({ line: 5, column: 34 })
    expect(ownPosition({ stack: `@\nrun@${app}`, line: 5, column: 18 })).toEqual({ line: 5, column: 18 })
  })

  it('looks past native frames: a built-in the script called raised it, at the script\'s call', () => {
    expect(ownPosition({ stack: `reduce@[native code]\nanonymous@\nrun@${app}`, line: 9, column: 3 })).toEqual({ line: 9, column: 3 })
  })

  it('has none when the nearest frame is the engine\'s own: plot() or ta.* made the error, and where the script called it is not written', () => {
    expect(ownPosition({ stack: `plotshape@${app}\nanonymous@\nrun@${app}`, line: 4, column: 38 })).toBeNull()
  })

  it('has none without a line, and none for what is not an error with a stack', () => {
    expect(ownPosition({ stack: 'anonymous@\nrun@x:1:1' })).toBeNull()
    expect(ownPosition({ stack: 'anonymous@', line: Number.NaN })).toBeNull()
    expect(ownPosition({ line: 3, column: 1 })).toBeNull()
    expect(ownPosition(null)).toBeNull()
    expect(ownPosition('boom')).toBeNull()
  })

  it('takes column 1 when the engine gives none', () => {
    expect(ownPosition({ stack: 'anonymous@', line: 6 })).toEqual({ line: 6, column: 1 })
  })

  it('is not used for V8\'s or Firefox\'s stacks, which name the script', () => {
    expect(ownPosition({ stack: 'Error: x\n    at eval (candl-script.js:7:3)', line: 7, column: 3 })).toBeNull()
    expect(ownPosition({ stack: 'anonymous@candl-script.js:7:3\nrun@blob:null/x:1:1', line: 7, column: 3 })).toBeNull()
  })
})

describe('a syntax error', () => {
  it('is where the parser stops: a stray token on line 3', () => {
    const source = 'const a = 1\nconst b = 2\nconst c = ;\nplot(close)'
    expect(syntaxErrorPosition(source, parse)).toEqual({ line: 3, column: 11 })
  })

  it('is on line 1 for a mistake on the first line, whatever the engine wraps above it', () => {
    expect(syntaxErrorPosition('const = 5', parse)).toEqual({ line: 1, column: 7 })
  })

  it('is where the code runs out when a bracket is never closed: the last line', () => {
    const source = 'plot(close)\nconst x = [1, 2'
    expect(syntaxErrorPosition(source, parse)?.line).toBe(2)
  })

  it('catches what strict mode refuses, as the engine runs it', () => {
    expect(syntaxErrorPosition('plot(close)\nconst n = 010', parse)?.line).toBe(2)
    expect(syntaxErrorPosition('plot(close)\nwith (Math) { plot(close) }', parse)?.line).toBe(2)
  })

  it('allows what a function body allows, a return at the top, and finds nothing in a good script', () => {
    expect(syntaxErrorPosition('plot(close)\nreturn', parse)).toBeNull()
    expect(syntaxErrorPosition('const fast = ta.sma(close, 9)\nplot(fast)', parse)).toBeNull()
  })

  it('is counted in the script as written when it has blank lines and tabs before the mistake', () => {
    const source = '\n\n\t\tconst c = ;\n'
    expect(syntaxErrorPosition(source, parse)).toEqual({ line: 3, column: 13 })
  })
})

describe('the word import in a script', () => {
  it('is refused where it is written', () => {
    let caught: unknown
    try {
      compileScript('plot(close)\nconst m = import("x")')
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(ScriptError)
    expect(caught).toMatchObject({ line: 2, column: 11, reason: IMPORT_REFUSED })
    expect((caught as Error).message).toBe(`Line 2, column 11: ${IMPORT_REFUSED}`)
  })
})

describe('the message', () => {
  it('says where, then what', () => {
    expect(describeScriptError('foo is not defined', { line: 12, column: 4 })).toBe('Line 12, column 4: foo is not defined')
    expect(describeScriptError('Stopped: took more than 400 ms.', null)).toBe('Stopped: took more than 400 ms.')
  })

  it('is a ScriptError\'s message, with the place and the plain reason kept for the editor', () => {
    const error = new ScriptError('foo is not defined', 'ReferenceError', { line: 12, column: 4 })
    expect(error.message).toBe('Line 12, column 4: foo is not defined')
    expect(error).toMatchObject({ reason: 'foo is not defined', kind: 'ReferenceError', line: 12, column: 4 })
    const unplaced = new ScriptError('Unexpected token ;', 'SyntaxError')
    expect(unplaced.line).toBeUndefined()
    expect(unplaced.at({ line: 3, column: 9 }).message).toBe('Line 3, column 9: Unexpected token ;')
    expect(unplaced.at(null)).toBe(unplaced)
  })
})
