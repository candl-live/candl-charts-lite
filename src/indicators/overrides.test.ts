import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { makeCandles } from './__fixtures__/candles'
import versions from './__fixtures__/builtin-versions.json'
import { customIndicatorDefinition, type CustomIndicatorScript } from './custom'
import { IndicatorRegistry, type OverrideStore } from './index'
import type { ScriptOverride } from './overrides'
import { BUILTIN_SCRIPTS } from './scripts'
import { inProcessDeclarer, setDeclarer, whenDeclared } from './scripting/declarations'
import { candlesToColumns, compileScript, hashSource, runScript } from './scripting/engine'
import { validateOutputs } from './scripting/validate'

function memoryStore(initial: ScriptOverride[] = []): OverrideStore & { saved: ScriptOverride[] } {
  const store = {
    saved: initial.map((entry) => ({ ...entry })),
    load: () => store.saved.map((entry) => ({ ...entry })),
    save: (overrides: readonly ScriptOverride[]) => { store.saved = overrides.map((entry) => ({ ...entry })) },
  }
  return store
}

const RSI = BUILTIN_SCRIPTS.find((script) => script.id === 'rsi')!
// The original's inputs, in declaration order.
const RSI_KEYS = ['period', 'source', 'calculateDivergence', 'maType', 'maLength', 'bbMult']
// An edit that changes the default length and adds an input and a plot.
const RSI_EDIT = RSI.source
  .replace("input.int('period', 'RSI Length', 14,", "input.int('period', 'RSI Length', 21,")
  .concat("\nconst smooth = input.int('smooth', 'Smoothing', 5, { min: 1 })\nplot(ta.sma(ta.rsi(src, period), smooth), { name: 'rsi-ma', color: '#00ff00' })\n")

beforeAll(() => setDeclarer(inProcessDeclarer))
afterAll(() => setDeclarer(null))

describe('editing a built-in', () => {
  it('an edit replaces the original for that id, with its own declared inputs', async () => {
    const store = memoryStore()
    const registry = new IndicatorRegistry(BUILTIN_SCRIPTS, store)
    expect(registry.saveEdit('rsi', RSI_EDIT)).toBe('modified')
    expect(store.saved).toEqual([expect.objectContaining({ builtinId: 'rsi', baseVersion: RSI.version, source: RSI_EDIT })])

    // Before the declare pass lands, the edit already runs, with the original's inputs.
    const pending = registry.get('rsi')!
    expect(pending.script?.source).toBe(RSI_EDIT)
    expect(pending.params.map((p) => p.key)).toEqual(RSI_KEYS)

    await whenDeclared(RSI_EDIT)
    const declared = registry.get('rsi')!
    expect(declared.params.map((p) => [p.key, p.default])).toEqual([['period', 21], ['source', 0], ['calculateDivergence', 0], ['maType', 1], ['maLength', 14], ['bbMult', 2], ['smooth', 5]])
    expect(declared.range).toEqual([0, 100])
    expect(registry.status('rsi')).toEqual({ state: 'modified', version: RSI.version, baseVersion: RSI.version, originalUpdated: false })
    // Other built-ins are untouched.
    expect(registry.get('macd')).toBe(registry.original('macd'))
  })

  it('a preview runs unsaved source in place until cleared, and stores nothing', () => {
    const store = memoryStore()
    const registry = new IndicatorRegistry(BUILTIN_SCRIPTS, store)
    let changes = 0
    registry.onChange(() => { changes += 1 })
    registry.preview('rsi', RSI_EDIT)
    expect(registry.get('rsi')!.script?.source).toBe(RSI_EDIT)
    expect(registry.isPreviewing('rsi')).toBe(true)
    // The editor's view of what's saved is unchanged.
    expect(registry.source('rsi')).toBe(RSI.source)
    expect(registry.status('rsi')).toEqual({ state: 'original', version: RSI.version })
    expect(store.saved).toEqual([])
    registry.preview('rsi', null)
    expect(registry.get('rsi')).toBe(registry.original('rsi'))
    expect(changes).toBe(2)
  })

  it('a preview stands in for a saved edit, which comes back when it clears', () => {
    const registry = new IndicatorRegistry(BUILTIN_SCRIPTS, memoryStore())
    registry.saveEdit('rsi', RSI_EDIT)
    registry.preview('rsi', RSI.source)
    expect(registry.get('rsi')).toBe(registry.original('rsi'))
    registry.preview('rsi', null)
    expect(registry.get('rsi')!.script?.source).toBe(RSI_EDIT)
  })

  it('revert deletes the edit and restores the original byte for byte', async () => {
    const store = memoryStore()
    const registry = new IndicatorRegistry(BUILTIN_SCRIPTS, store)
    registry.saveEdit('rsi', RSI_EDIT)
    await whenDeclared(RSI_EDIT)
    registry.revert('rsi')

    expect(store.saved).toEqual([])
    expect(registry.override('rsi')).toBeUndefined()
    expect(registry.status('rsi')).toEqual({ state: 'original', version: RSI.version })
    const def = registry.get('rsi')!
    expect(def).toBe(registry.original('rsi'))
    expect(def.script?.source).toBe(RSI.source)
    expect(def.script?.hash).toBe(hashSource(RSI.source))
    // And it computes the original values again.
    const candles = makeCandles(300)
    const fresh = new IndicatorRegistry(BUILTIN_SCRIPTS, memoryStore())
    expect(def.compute(candles, { period: 14, source: 0 })).toEqual(fresh.get('rsi')!.compute(candles, { period: 14, source: 0 }))
  })

  it('saving source identical to the original stores nothing', () => {
    const store = memoryStore()
    const registry = new IndicatorRegistry(BUILTIN_SCRIPTS, store)
    registry.saveEdit('rsi', RSI_EDIT)
    expect(registry.saveEdit('rsi', RSI.source)).toBe('original')
    expect(store.saved).toEqual([])
    expect(registry.status('rsi')?.state).toBe('original')
  })

  it('edits load from storage at startup and apply immediately', () => {
    const registry = new IndicatorRegistry(BUILTIN_SCRIPTS, memoryStore([{ builtinId: 'rsi', baseVersion: RSI.version, source: RSI_EDIT, updatedAt: 1 }]))
    expect(registry.get('rsi')!.script?.source).toBe(RSI_EDIT)
  })

  it('an edit for an unknown built-in in storage is ignored', () => {
    const registry = new IndicatorRegistry(BUILTIN_SCRIPTS, memoryStore([{ builtinId: 'gone', baseVersion: 1, source: 'plot(close)', updatedAt: 1 }]))
    expect(registry.override('gone')).toBeUndefined()
  })

  it('an edit whose declare pass fails still runs, keeps the original inputs, and reports the error', async () => {
    const broken = `${RSI.source}\nconst x = ;`
    const registry = new IndicatorRegistry(BUILTIN_SCRIPTS, memoryStore())
    registry.saveEdit('rsi', broken)
    await whenDeclared(broken)
    const status = registry.status('rsi')
    expect(status?.state).toBe('modified')
    expect(status?.state === 'modified' && status.error).toMatch(/Unexpected token|SyntaxError/)
    expect(registry.get('rsi')!.params.map((p) => p.key)).toEqual(RSI_KEYS)
    expect(registry.get('rsi')!.script?.source).toBe(broken)
  })

  it('notifies listeners on save and revert', () => {
    const registry = new IndicatorRegistry(BUILTIN_SCRIPTS, memoryStore())
    let calls = 0
    const off = registry.onChange(() => { calls += 1 })
    registry.saveEdit('rsi', RSI_EDIT)
    registry.revert('rsi')
    registry.revert('rsi') // nothing to revert: no event
    off()
    registry.saveEdit('rsi', RSI_EDIT)
    expect(calls).toBe(2)
  })
})

describe('a newer original ships after the user edited theirs', () => {
  const V2 = [{ id: 'demo', version: 2, source: "//@name Demo\n//@short D\nplot(ta.sma(close, input.int('len', 'Length', 10)), { name: 'demo' })" }]
  const EDIT_OF_V1 = "//@name Demo\n//@short D\nplot(ta.ema(close, input.int('len', 'Length', 10)), { name: 'demo' })"

  it('the edit keeps running and is flagged as made from an older original', () => {
    const registry = new IndicatorRegistry(V2, memoryStore([{ builtinId: 'demo', baseVersion: 1, source: EDIT_OF_V1, updatedAt: 1 }]))
    expect(registry.get('demo')!.script?.source).toBe(EDIT_OF_V1)
    expect(registry.status('demo')).toMatchObject({ state: 'modified', version: 2, baseVersion: 1, originalUpdated: true })
  })

  it('"Keep mine" rebases the edit on the new original', () => {
    const store = memoryStore([{ builtinId: 'demo', baseVersion: 1, source: EDIT_OF_V1, updatedAt: 1 }])
    const registry = new IndicatorRegistry(V2, store)
    registry.keepEdit('demo')
    expect(registry.status('demo')).toMatchObject({ state: 'modified', baseVersion: 2, originalUpdated: false })
    expect(registry.get('demo')!.script?.source).toBe(EDIT_OF_V1)
    expect(store.saved[0].baseVersion).toBe(2)
  })

  it('"Revert to new original" brings back v2', () => {
    const registry = new IndicatorRegistry(V2, memoryStore([{ builtinId: 'demo', baseVersion: 1, source: EDIT_OF_V1, updatedAt: 1 }]))
    registry.revert('demo')
    expect(registry.get('demo')!.script?.source).toBe(V2[0].source)
    expect(registry.status('demo')).toEqual({ state: 'original', version: 2 })
  })

  it('re-saving an outdated edit keeps it flagged until the user decides', () => {
    const registry = new IndicatorRegistry(V2, memoryStore([{ builtinId: 'demo', baseVersion: 1, source: EDIT_OF_V1, updatedAt: 1 }]))
    registry.saveEdit('demo', `${EDIT_OF_V1}\n// tweak`)
    expect(registry.status('demo')).toMatchObject({ originalUpdated: true })
  })
})

describe('save as copy', () => {
  it('a custom script made from an edit declares the same inputs and computes the same values', async () => {
    // Its own source string, so the module-wide declaration cache is cold.
    const source = `${RSI_EDIT}// copied\n`
    const copy: CustomIndicatorScript = { id: 'copy', name: 'RSI (copy)', placement: 'pane', source, updatedAt: 1 }
    expect(customIndicatorDefinition(copy).params).toEqual([]) // declare pass not run yet
    await whenDeclared(source)
    expect(customIndicatorDefinition(copy).params.map((p) => p.key)).toEqual([...RSI_KEYS, 'smooth'])
    expect(customIndicatorDefinition(copy).range).toEqual([0, 100])
    const columns = candlesToColumns(makeCandles(200))
    const run = (source: string) => validateOutputs(runScript(compileScript(source), { period: 9 }, columns).outputs, 200)
    expect(run(copy.source)).toEqual(run(RSI_EDIT))
  })
})

describe('shipped originals', () => {
  // builtin-versions.json pins each original's hash and version. Changing a
  // shipped script must bump its version (or users with an edit of it never
  // see "Original updated"), and the pin must be updated with it.
  it('every shipped source matches its pinned hash and version', async () => {
    const env = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}
    if (env.UPDATE_PINS === '1') {
      // UPDATE_PINS=1 npx vitest run src/indicators/overrides.test.ts
      const fsModule = 'node:fs'
      const { writeFileSync } = await import(/* @vite-ignore */ fsModule) as { writeFileSync(path: string, data: string): void }
      const next = Object.fromEntries(BUILTIN_SCRIPTS.map((script) => [script.id, { version: script.version, hash: hashSource(script.source) }]))
      writeFileSync('src/indicators/__fixtures__/builtin-versions.json', `${JSON.stringify(next, null, 1)}\n`)
      return
    }
    const pinned = versions as Record<string, { version: number; hash: string }>
    expect(Object.keys(pinned).sort(), 're-pin with UPDATE_PINS=1 npx vitest run src/indicators/overrides.test.ts').toEqual(BUILTIN_SCRIPTS.map((script) => script.id).sort())
    for (const script of BUILTIN_SCRIPTS) {
      const pin = pinned[script.id]
      const hash = hashSource(script.source)
      if (pin.hash !== hash) {
        expect(script.version, `${script.id} changed: bump its version in scripts/index.ts`).toBeGreaterThan(pin.version)
      }
      expect({ version: script.version, hash }, `${script.id}: re-pin with UPDATE_PINS=1 npx vitest run src/indicators/overrides.test.ts`)
        .toEqual({ version: pin.version, hash: pin.hash })
    }
  })
})
