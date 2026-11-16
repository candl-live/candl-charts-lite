/**
 * What a script worker does to its own realm before any script runs: only the
 * language itself stays within reach, and none of it can be changed.
 *
 * - Every global that isn't on ALLOWED_GLOBALS goes, wherever along the global's
 *   prototype chain it lives, and its name is pinned to undefined. A list of what
 *   may stay, not of what must go: whatever a browser adds next (another way to
 *   reach the network, to schedule work, to talk to the page) is gone unasked.
 * - Every object the language provides is frozen, found by walking from the
 *   allowed globals through every property, accessor and prototype, with the
 *   ones no global names (the iterator, generator and async prototypes) started
 *   from samples. A script can't patch one for the script that runs next.
 *
 * It has no imports and reads nothing but the global it is given and this
 * realm's own syntax, so a test can evaluate it inside a realm of its own.
 */

/** The globals a script may reach: the language's own, less the ones that compile text, wait or watch the collector. */
export const ALLOWED_GLOBALS: ReadonlySet<string> = new Set([
  'Infinity', 'NaN', 'undefined',
  'isFinite', 'isNaN', 'parseFloat', 'parseInt', 'decodeURI', 'decodeURIComponent', 'encodeURI', 'encodeURIComponent', 'escape', 'unescape',
  'Object', 'Array', 'String', 'Number', 'Boolean', 'Symbol', 'BigInt', 'Date', 'RegExp', 'Promise', 'Proxy', 'Iterator',
  'Map', 'Set', 'WeakMap', 'WeakSet',
  'Error', 'AggregateError', 'EvalError', 'RangeError', 'ReferenceError', 'SyntaxError', 'TypeError', 'URIError',
  'ArrayBuffer', 'DataView', 'Float16Array', 'Float32Array', 'Float64Array', 'Int8Array', 'Int16Array', 'Int32Array',
  'Uint8Array', 'Uint8ClampedArray', 'Uint16Array', 'Uint32Array', 'BigInt64Array', 'BigUint64Array',
  'Math', 'JSON', 'Reflect', 'Intl',
])

type Bag = Record<string, unknown>

const isObject = (value: unknown): value is object => (typeof value === 'object' && value !== null) || typeof value === 'function'

/** The prototypes of the four kinds of function: each one's `constructor` compiles text. */
function functionPrototypes(): object[] {
  return [
    Object.getPrototypeOf(function () {}),
    Object.getPrototypeOf(async function () {}),
    Object.getPrototypeOf(function* () {}),
    Object.getPrototypeOf(async function* () {}),
  ]
}

/** Objects whose prototypes no global names; the walk starts from them too. A sample an engine can't make is skipped. */
function unnamedIntrinsics(): object[] {
  type Segmenter = { segment(text: string): Iterable<unknown> }
  const segmenter = (): Segmenter => new ((Intl as unknown as Bag).Segmenter as new () => Segmenter)()
  const samples: (() => unknown)[] = [
    () => [][Symbol.iterator](),
    () => ''[Symbol.iterator](),
    () => ''.matchAll(/x/g),
    () => new Map()[Symbol.iterator](),
    () => new Set()[Symbol.iterator](),
    () => (function* () {})(),
    () => (async function* () {})(),
    () => (async function () {})(),
    // What a strict function's `arguments.callee` throws with: a function of its own, shared by all of them.
    () => (function () { return Object.getOwnPropertyDescriptor(arguments, 'callee')?.get })(),
    () => segmenter().segment(''),
    () => segmenter().segment('')[Symbol.iterator](),
    () => ([].values() as unknown as { map(fn: (value: unknown) => unknown): unknown }).map((value) => value),
    () => ((globalThis as Bag).Iterator as { from(source: unknown): unknown }).from({ next: () => ({ done: true, value: undefined }) }),
  ]
  const found: object[] = []
  for (const sample of samples) {
    try {
      const value = sample()
      if (isObject(value)) found.push(typeof value === 'function' ? value : Object.getPrototypeOf(value) as object)
    } catch { /* this engine has no such thing */ }
  }
  return found
}

/** Takes every global that isn't allowed out of reach. Returns the names it could not remove (an engine that refuses). */
function stripGlobals(global: object, allowed: ReadonlySet<string>): string[] {
  const names = new Set<string>()
  // The global's own, and what it inherits from the worker's own prototypes; Object.prototype is the language's.
  for (let target: object | null = global; target && target !== Object.prototype; target = Object.getPrototypeOf(target)) {
    for (const name of Object.getOwnPropertyNames(target)) {
      if (allowed.has(name)) continue
      names.add(name)
      try { delete (target as Bag)[name] } catch { /* not deletable: pinned below if it can be */ }
    }
  }
  const left: string[] = []
  for (const name of names) {
    // An undefined own property that can't be changed, so the name can't be put back either.
    try {
      Object.defineProperty(global, name, { value: undefined, writable: false, enumerable: false, configurable: false })
    } catch { /* already fixed in place */ }
    const descriptor = Object.getOwnPropertyDescriptor(global, name)
    if (!descriptor || !('value' in descriptor) || descriptor.value !== undefined || descriptor.writable) left.push(name)
  }
  return left
}

/** Freezes `roots` and everything reachable from them through properties, accessors and prototypes. */
function harden(roots: readonly unknown[]): void {
  const seen = new Set<object>()
  const pending: unknown[] = [...roots]
  while (pending.length > 0) {
    const value = pending.pop()
    if (!isObject(value) || seen.has(value)) continue
    seen.add(value)
    try { Object.freeze(value) } catch { /* an engine may refuse one; the rest still freeze */ }
    pending.push(Object.getPrototypeOf(value))
    for (const key of Reflect.ownKeys(value)) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key)
      if (!descriptor) continue
      // An accessor's functions are followed, never called.
      if ('value' in descriptor) pending.push(descriptor.value)
      else pending.push(descriptor.get, descriptor.set)
    }
  }
}

/**
 * Locks `global`'s realm down (call it from code of that realm, after capturing
 * whatever the caller itself still needs). Returns the names of the globals it
 * could not take away, none in the browsers this was tried in.
 */
export function lockdown(global: object, allowed: ReadonlySet<string> = ALLOWED_GLOBALS): string[] {
  const fnProtos = functionPrototypes()
  const hidden = unnamedIntrinsics()
  const left = stripGlobals(global, allowed)
  // Any function's .constructor would hand back a constructor that compiles text.
  for (const proto of fnProtos) {
    try {
      Object.defineProperty(proto, 'constructor', { value: undefined, writable: false, enumerable: false, configurable: false })
    } catch { /* already fixed in place */ }
  }
  const kept: unknown[] = []
  for (const name of allowed) {
    const descriptor = Object.getOwnPropertyDescriptor(global, name)
    if (descriptor && 'value' in descriptor) kept.push(descriptor.value)
  }
  harden([...kept, ...fnProtos, ...hidden])
  try { Object.freeze(global) } catch { /* engines may refuse to freeze the global */ }
  return left
}
