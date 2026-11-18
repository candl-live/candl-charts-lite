import { fileURLToPath } from 'node:url'
import { createContext, runInContext, type Context } from 'node:vm'
import { buildSync } from 'esbuild'
import { describe, expect, it } from 'vitest'
import { makeCandles } from '../__fixtures__/candles'
import { BUILTIN_SCRIPTS } from '../scripts'
import { IMPORT_REFUSED, SCRIPT_LEVEL_CAP, SCRIPT_OUTPUT_CAP, candlesToColumns, compileScript, compileTrackedScript, runScript } from './engine'
import { ScriptError } from './script-error'
import { SCRIPT_MAX_LEVELS, SCRIPT_MAX_PLOTS, validateResult } from './validate'

const columns = candlesToColumns(makeCandles(50))

/** A file of this folder as one script a realm of its own can evaluate. */
function bundled(file: string, globalName?: string): string {
  const built = buildSync({
    entryPoints: [fileURLToPath(new URL(file, import.meta.url))],
    bundle: true,
    format: 'iife',
    write: false,
    target: 'es2022',
    ...(globalName ? { globalName } : {}),
  })
  return built.outputFiles[0].text
}

describe('the word import', () => {
  const refused = (source: string): void => {
    expect(() => compileScript(source), JSON.stringify(source)).toThrow(IMPORT_REFUSED)
  }

  it('is refused however the call is spelled: comments and line breaks a browser reads and a pattern may not', () => {
    refused('import("https://example.com/x.js")')
    refused('import /* hi */ ("x")')
    refused('const m = import.meta')
    // A comment that opens with <!-- runs to the end of the line.
    refused('import<!--x\n("https://example.com/x.js")')
    // A line comment ends at a carriage return, and at either of the two separators.
    refused('import//x\r("https://example.com/x.js")')
    refused('import//x ("https://example.com/x.js")')
    refused('import//x ("https://example.com/x.js")')
    refused('import\n-->x\n("https://example.com/x.js")')
    refused('plot(close);import\t ﻿("x")')
    refused('const f = () =>import("x")')
  })

  it('is refused in a comment or a text too, and says where', () => {
    refused('// import the data first\nplot(close)')
    refused("plot(close, { name: 'import' })")
    let caught: unknown
    try {
      compileScript("plot(close)\nplot(close, { name: 'net import' })")
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(ScriptError)
    expect(caught).toMatchObject({ line: 2, column: 26 })
  })

  it('leaves longer words alone', () => {
    for (const source of ['const reimported = 1; plot(close)', 'const important = 2; plot(close)', 'const imports = 3; plot(close)', 'const import_1 = 4; plot(close)']) {
      expect(() => compileScript(source), source).not.toThrow()
    }
  })

  it('is refused in a script whose calls are marked as well', () => {
    expect(() => compileTrackedScript('import("x")', () => {}, (_entered, value) => value)).toThrow(IMPORT_REFUSED)
  })

  it('is checked in time that grows with the script, not faster', () => {
    const started = performance.now()
    expect(() => compileScript(`import${'/**/'.repeat(200_000)}x`)).toThrow(IMPORT_REFUSED)
    expect(performance.now() - started).toBeLessThan(500)
  })
})

describe('caps while a script runs', () => {
  it('are the ones the page accepts', () => {
    expect(SCRIPT_LEVEL_CAP).toBe(SCRIPT_MAX_LEVELS)
    expect(SCRIPT_OUTPUT_CAP).toBe(SCRIPT_MAX_PLOTS)
  })

  it('stop a loop of hline(), bgfill() or plot() at the cap', () => {
    expect(() => runScript(compileScript('for (let i = 0; i < 1e9; i++) hline(i)'), {}, columns)).toThrow(/at most 32 levels/)
    expect(() => runScript(compileScript('for (let i = 0; i < 1e9; i++) bgfill(i, i + 1)'), {}, columns)).toThrow(/at most 32 level fills/)
    expect(() => runScript(compileScript('for (let i = 0; i < 1e9; i++) plot(close)'), {}, columns)).toThrow(/at most 64 outputs/)
    expect(() => runScript(compileScript('for (let i = 0; i < 1e9; i++) barcolor(close)'), {}, columns)).toThrow(/at most 64 outputs/)
  })

  it('leave a script at the cap alone', () => {
    const raw = runScript(compileScript('for (let i = 0; i < 32; i++) { hline(i); bgfill(i, i + 1) }\nfor (let i = 0; i < 64; i++) plot(close)'), {}, columns)
    expect([raw.levels.length, raw.fills.length, raw.outputs.length]).toEqual([32, 32, 64])
  })

  it('refuse a market name longer than the page accepts', () => {
    expect(() => runScript(compileScript(`request('${'X'.repeat(81)}', '1D')`), {}, columns)).toThrow(/at most 80 characters/)
  })
})

describe('bar_index and barstate', () => {
  const values = (source: string): unknown[] => Array.from(runScript(compileScript(source), {}, columns).outputs[0].values as ArrayLike<unknown>)

  it('are there for a script that names them', () => {
    expect(values('plot(bar_index)')).toEqual(Array.from({ length: 50 }, (_, i) => i))
    expect(values('plot(barstate.isfirst.map(Number))')).toEqual([1, ...new Array(49).fill(0)])
    expect(values('plot(barstate.islast.map(Number))')).toEqual([...new Array(49).fill(0), 1])
    expect(values('plot(bar_index.map((i) => (barstate.islast[i] ? i : 0)))')[49]).toBe(49)
  })

  it('are there for a script that reaches its parameters without naming them, and one whose calls are marked', () => {
    const position = values('plot(Array.from(arguments).find((value) => Array.isArray(value) && value.length === 50 && value[49] === 49))')
    expect(position[49]).toBe(49)
    const tracked = compileTrackedScript('plot(close)', () => {}, (_entered, value) => value)
    expect(() => runScript(tracked, {}, columns)).not.toThrow()
  })

  it('are left out of a run that never names them, which draws the same', () => {
    expect(values('plot(close)')).toEqual(Array.from(columns.close))
    expect(values('plot(typeof arguments === "object" ? close : close)').length).toBe(50)
    // An empty history has no first or last bar.
    const empty = runScript(compileScript('plot(barstate.isfirst.concat(barstate.islast).map(Number))'), {}, candlesToColumns([]))
    expect(Array.from(empty.outputs[0].values as ArrayLike<unknown>)).toEqual([])
  })
})

describe('lockdown, in a realm of its own', () => {
  const context = createContext({})
  runInContext(bundled('./lockdown.ts', 'Lockdown'), context)
  const inRealm = <T>(code: string): T => runInContext(`'use strict';\n${code}`, context) as T

  // A stand-in for a worker's global: the language's own globals, a few a browser adds (its own, and inherited), one fixed in place.
  inRealm(`
    const inherited = { get self() { return fake }, FontFace() {}, addEventListener() {} }
    var fake = Object.create(inherited)
    for (const name of Lockdown.ALLOWED_GLOBALS) {
      if (name in globalThis) Object.defineProperty(fake, name, { value: globalThis[name], writable: true, configurable: true })
    }
    for (const name of ['fetch', 'WebSocketStream', 'queueMicrotask', 'MessageChannel', 'setTimeout', 'eval', 'Function', 'WebAssembly', 'Atomics', 'globalThis']) {
      Object.defineProperty(fake, name, { value() {}, writable: true, configurable: true })
    }
    Object.defineProperty(fake, 'fixed', { value: 1, writable: false, configurable: false })
    var inheritedNames = () => Object.getOwnPropertyNames(inherited)
    var left = Lockdown.lockdown(fake)
  `)

  it('takes away every global that is not the language\'s own, inherited ones too', () => {
    const gone = inRealm<string>(`['fetch', 'FontFace', 'WebSocketStream', 'queueMicrotask', 'MessageChannel', 'setTimeout', 'eval', 'Function', 'WebAssembly', 'Atomics', 'globalThis', 'self', 'addEventListener'].map((name) => typeof fake[name]).join()`)
    expect(gone.split(',').every((type) => type === 'undefined')).toBe(true)
    expect(inRealm<number>('inheritedNames().length')).toBe(0)
    expect(inRealm<boolean>(`Object.getOwnPropertyDescriptor(fake, 'fetch').configurable || Object.getOwnPropertyDescriptor(fake, 'fetch').writable`)).toBe(false)
  })

  it('keeps the language, and says what it could not take away', () => {
    expect(inRealm<boolean>('fake.Math === Math && fake.Float64Array === Float64Array && fake.Promise === Promise')).toBe(true)
    expect(inRealm<string>('left.join()')).toBe('fixed')
    expect(inRealm<boolean>('Object.isFrozen(fake)')).toBe(true)
  })

  it('freezes what no global names: iterators, generators, async functions', () => {
    const frozen = inRealm<string>(`[
      Object.getPrototypeOf([][Symbol.iterator]()),
      Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]())),
      Object.getPrototypeOf(''[Symbol.iterator]()),
      Object.getPrototypeOf(''.matchAll(/x/g)),
      Object.getPrototypeOf(new Map().entries()),
      Object.getPrototypeOf(new Set().values()),
      Object.getPrototypeOf(Object.getPrototypeOf((function* () {})())),
      Object.getPrototypeOf(function* () {}),
      Object.getPrototypeOf(Object.getPrototypeOf((async function* () {})())),
      Object.getPrototypeOf(Object.getPrototypeOf(Object.getPrototypeOf((async function* () {})()))),
      Object.getPrototypeOf(async function () {}),
      Object.getPrototypeOf(Float64Array),
      Object.getPrototypeOf(Float64Array).prototype,
    ].map((value) => Object.isFrozen(value)).join()`)
    expect(frozen.split(',').every((flag) => flag === 'true'), frozen).toBe(true)
  })

  it('freezes everything the allowed globals lead to', () => {
    const frozen = inRealm<string>(`[
      Object, Object.prototype, Array.prototype, Array.prototype.map, Function.prototype, Promise, Promise.prototype, Proxy, Reflect, JSON, Math,
      ReferenceError, ReferenceError.prototype, EvalError.prototype, URIError.prototype, AggregateError.prototype,
      Intl, Intl.NumberFormat, Intl.NumberFormat.prototype, Intl.DateTimeFormat.prototype,
      RegExp.prototype, Object.getOwnPropertyDescriptor(RegExp.prototype, 'flags').get, Symbol, Symbol.prototype, Date.prototype, Map.prototype, WeakMap.prototype,
      BigInt64Array.prototype, DataView.prototype, ArrayBuffer.prototype,
    ].map((value) => Object.isFrozen(value)).join()`)
    expect(frozen.split(',').every((flag) => flag === 'true'), frozen).toBe(true)
  })

  it('leaves a script nothing to patch for the next one', () => {
    for (const patch of [
      `Object.getPrototypeOf(''.matchAll(/x/g)).next = () => ({ done: true })`,
      `Object.getPrototypeOf([][Symbol.iterator]()).next = () => ({ done: true })`,
      `Array.prototype.map = () => []`,
      `Object.defineProperty(Object.prototype, 'polluted', { value: 1 })`,
      `Promise.prototype.then = () => {}`,
      `Math.max = () => 0`,
      `Intl.NumberFormat.prototype.format = () => ''`,
    ]) {
      expect(inRealm<string>(`(() => { try { ${patch}; return 'patched' } catch (error) { return error.name } })()`), patch).toBe('TypeError')
    }
  })

  it('leaves no function a way to the constructors that compile text', () => {
    expect(inRealm<string>(`[(function () {}).constructor, (async () => {}).constructor, (function* () {}).constructor, (async function* () {}).constructor].map((value) => typeof value).join()`)).toBe('undefined,undefined,undefined,undefined')
  })
})

describe('the worker, in a realm of its own', () => {
  interface Answer { requestId?: string; ok?: boolean; error?: string; kind?: string; outputs?: Record<string, unknown>[]; levels?: Record<string, unknown>[]; shapes?: Record<string, Record<string, unknown>[]>; type?: string }
  const posts: Answer[] = []
  const timers: (() => void)[] = []
  const listeners: ((event: { data: unknown }) => void)[] = []
  const host = (): void => {}
  const context: Context = createContext({
    postMessage: (answer: Answer) => { posts.push(answer) },
    addEventListener: (_type: string, listener: (event: { data: unknown }) => void) => { listeners.push(listener) },
    setTimeout: (task: () => void) => { timers.push(task) },
    fetch: host, FontFace: host, WebSocketStream: host, queueMicrotask: host, MessageChannel: host, importScripts: host, requestAnimationFrame: host, Notification: host,
  })
  runInContext('globalThis.self = globalThis', context)
  runInContext(bundled('./worker.ts'), context)
  // The candles are made in the worker's realm, as a message's are.
  const send = (code: string): void => listeners[0]({ data: runInContext(`(${code})`, context) })
  send(`{ v: 1, type: 'data', datasetId: 'd', version: 1, columns: Object.fromEntries(['time', 'open', 'high', 'low', 'close', 'volume', 'buyVolume'].map((key) => [key, Float64Array.from({ length: 20 }, (_, i) => 100 + i)])) }`)

  let next = 0
  /** A run's answer, once the task that posts it has run. */
  const run = (source: string): Answer => {
    const requestId = `r${next++}`
    send(`{ v: 1, type: 'run', requestId: '${requestId}', hash: '${requestId}', source: ${JSON.stringify(source)}, datasetId: 'd', version: 1, params: {} }`)
    for (const task of timers.splice(0)) task()
    const answer = posts.find((post) => post.requestId === requestId)
    if (!answer) throw new Error('No answer.')
    return answer
  }

  it('says it is ready once it is locked down', () => {
    expect(posts[0]).toEqual({ v: 1, type: 'ready' })
  })

  it('posts an answer from a task of its own, after what the script left to run', () => {
    send(`{ v: 1, type: 'run', requestId: 'later', hash: 'later', source: 'plot(close)', datasetId: 'd', version: 1, params: {} }`)
    expect(posts.some((post) => post.requestId === 'later')).toBe(false)
    expect(timers.length).toBe(1)
    for (const task of timers.splice(0)) task()
    expect(posts.find((post) => post.requestId === 'later')?.ok).toBe(true)
  })

  it('leaves a script only the language: no network, no timers, no messaging, no compiling of text', () => {
    const names = ['fetch', 'FontFace', 'WebSocketStream', 'queueMicrotask', 'MessageChannel', 'importScripts', 'requestAnimationFrame', 'Notification', 'setTimeout', 'postMessage', 'addEventListener', 'WebAssembly', 'Atomics', 'SharedArrayBuffer', 'WeakRef', 'FinalizationRegistry']
    const answer = run(`plot(close, { name: [${names.map((name) => `typeof ${name}`).join(', ')}].filter((type) => type !== 'undefined').length + ' left' })`)
    expect(answer.outputs?.[0].name).toBe('0 left')
    expect(run('const f = (function () {}).constructor; plot(close, { name: typeof f })').outputs?.[0].name).toBe('undefined')
    expect(run('plot(close, { name: typeof eval })').outputs?.[0].name).toBe('undefined')
  })

  it('still runs a script that uses the language freely', () => {
    const answer = run(`
      const seen = new Map([...new Set(close)].map((value, i) => [i, value]))
      const text = JSON.stringify({ n: seen.size, m: Math.max(...close), d: new Date(0).getUTCFullYear() })
      const [first, ...rest] = close
      plot(close.map((value) => value - first + rest.length), { name: text.match(/"n":(\\d+)/)[1] + ':' + new Intl.NumberFormat('en-US').format(1234.5) })
    `)
    expect(answer.ok).toBe(true)
    expect(answer.outputs?.[0].name).toBe('20:1,234.5')
  })

  it('refuses a script that patches what the next one uses, and the next one is unharmed', () => {
    for (const patch of [
      `Object.getPrototypeOf(''.matchAll(/x/g)).next = function () { return { done: true } }`,
      `Object.getPrototypeOf([][Symbol.iterator]()).next = function () { return { done: true } }`,
      `Array.prototype.map = () => []`,
      `Float64Array.prototype.slice = () => new Float64Array(0)`,
    ]) {
      expect(run(`${patch}; plot(close)`), patch).toMatchObject({ ok: false, kind: 'TypeError' })
    }
    const after = run('//@name After\nconst [a, b] = close; plot(close.map((value) => value + a - b))')
    expect(after.ok).toBe(true)
    expect((after.outputs?.[0].values as Float64Array)[5]).toBe(104)
  })

  it('sends only the fields the page reads, as plain values of a bounded length', () => {
    const answer = run(`
      hline(1, { name: 'n'.repeat(5000), color: '#fff', junk: { deep: [1, 2, 3] }, dash: { toString() { return 'solid' } } })
      plot(close, { name: 'p', secret: { a: 1 }, color: 'c'.repeat(5000), colors: ['#fff', 'x'.repeat(100), 7] })
      label(1, 100, 't'.repeat(5000), { anchor: ['below'], extra: 1 })
    `)
    expect(answer.ok).toBe(true)
    expect(Object.keys(answer.levels![0]).sort()).toEqual(['color', 'name', 'value'])
    expect((answer.levels![0].name as string).length).toBe(500)
    expect(Object.keys(answer.outputs![0]).sort()).toEqual(['color', 'colors', 'name', 'style', 'values'])
    expect((answer.outputs![0].color as string).length).toBe(500)
    // Bar colours go packed: each colour once, each bar as its place in the palette plus one (0: none).
    const colors = answer.outputs![0].colors as { palette: unknown[]; index: ArrayLike<number> }
    expect(Array.from(colors.palette)).toEqual(['#fff'])
    expect(Array.from(colors.index)).toEqual([1, 0, 0])
    expect(Object.keys(answer.shapes!.labels[0]).sort()).toEqual(['index', 'price', 'text'])
    expect((answer.shapes!.labels[0].text as string).length).toBe(500)
  })

  it('stops a loop of hline() in the worker, and cuts a long error short', () => {
    expect(run('for (let i = 0; i < 1e9; i++) hline(i, { name: "x".repeat(1000) })')).toMatchObject({ ok: false, error: 'A script can draw at most 32 levels.' })
    const long = run('throw new Error("e".repeat(100000))')
    expect(long.ok).toBe(false)
    expect(long.error?.length).toBe(500)
  })

  it('refuses the word import before the script is compiled', () => {
    expect(run('import<!--x\n("https://example.com/x.js")')).toMatchObject({ ok: false, error: IMPORT_REFUSED })
  })

  it('runs every built-in as it runs outside a worker', () => {
    send(`{ v: 1, type: 'data', datasetId: 'long', version: 1, columns: (() => {
      const bars = 400
      const close = Float64Array.from({ length: bars }, (_, i) => 100 + 10 * Math.sin(i / 7) + i / 50)
      return {
        time: Float64Array.from({ length: bars }, (_, i) => 1_700_000_000_000 + i * 3_600_000),
        open: close.map((value, i) => value - Math.cos(i)),
        high: close.map((value) => value + 2),
        low: close.map((value) => value - 2),
        close,
        volume: Float64Array.from({ length: bars }, (_, i) => 1000 + (i % 13) * 50),
        buyVolume: Float64Array.from({ length: bars }, (_, i) => 500 + (i % 7) * 40),
      }
    })() }`)
    const failed: string[] = []
    for (const script of BUILTIN_SCRIPTS) {
      const requestId = `b${next++}`
      send(`{ v: 1, type: 'run', requestId: '${requestId}', hash: '${requestId}', source: ${JSON.stringify(script.source)}, datasetId: 'long', version: 1, params: {}, context: { symbol: 'TEST', interval: '1H' } }`)
      for (const task of timers.splice(0)) task()
      const answer = posts.find((post) => post.requestId === requestId)
      if (answer?.ok !== true) failed.push(`${script.id}: ${answer?.error ?? 'no answer'}`)
    }
    expect(failed).toEqual([])
  })

  it('draws every built-in as it draws outside a worker: no plot, level, fill, shape or option is lost on the way', () => {
    const bars = 400
    const close = Float64Array.from({ length: bars }, (_, i) => 100 + 10 * Math.sin(i / 7) + i / 50)
    const here = {
      time: Float64Array.from({ length: bars }, (_, i) => 1_700_000_000_000 + i * 3_600_000),
      open: close.map((value, i) => value - Math.cos(i)),
      high: close.map((value) => value + 2),
      low: close.map((value) => value - 2),
      close,
      volume: Float64Array.from({ length: bars }, (_, i) => 1000 + (i % 13) * 50),
      buyVolume: Float64Array.from({ length: bars }, (_, i) => 500 + (i % 7) * 40),
    }
    /** A value of the worker's realm as one of this realm, as a message would bring it. */
    const arrived = (value: unknown): unknown => {
      if (ArrayBuffer.isView(value)) {
        const view = value as unknown as ArrayLike<number> & { BYTES_PER_ELEMENT: number }
        return view.BYTES_PER_ELEMENT === 1 ? Uint8Array.from(view) : view.BYTES_PER_ELEMENT === 2 ? Uint16Array.from(view) : Float64Array.from(view)
      }
      if (Array.isArray(value)) return value.map(arrived)
      if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, arrived(entry)]))
      return value
    }
    /** A result with every series as a list (a gap is null), so the two ways of holding one compare. */
    const listed = (value: unknown): unknown => {
      if (ArrayBuffer.isView(value)) return Array.from(value as unknown as ArrayLike<number>, (entry) => (Number.isFinite(entry) ? entry : null))
      if (Array.isArray(value)) return value.map(listed)
      if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined).map(([key, entry]) => [key, listed(entry)]))
      return typeof value === 'number' && !Number.isFinite(value) ? null : value
    }
    let compared = 0
    for (const script of BUILTIN_SCRIPTS) {
      const requestId = `c${next++}`
      send(`{ v: 1, type: 'run', requestId: '${requestId}', hash: '${requestId}', source: ${JSON.stringify(script.source)}, datasetId: 'long', version: 1, params: {}, context: { symbol: 'TEST', interval: '1H' } }`)
      for (const task of timers.splice(0)) task()
      const answer = posts.find((post) => post.requestId === requestId)
      const throughWorker = validateResult(arrived(answer), bars)
      const direct = validateResult(runScript(compileScript(script.source), {}, here, { symbol: 'TEST', interval: '1H', resolved: {} }), bars)
      expect(listed(throughWorker), script.id).toEqual(listed(direct))
      compared += 1
    }
    expect(compared).toBe(BUILTIN_SCRIPTS.length)
  })
})
