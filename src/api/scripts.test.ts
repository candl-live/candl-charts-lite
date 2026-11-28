import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as scriptRuntime from '../indicators/script-runtime'
import { inProcessDeclarer, setDeclarer } from '../indicators/scripting/declarations'

// The saved scripts (the editor's list) and createScriptIndicator: kept in localStorage under the package's key unless a
// chart turned that off, each an indicator charts add by 'script:<id>', checked by the script engine before it is added.

const SMA = 'const n = input.int("length", "Length", 5, { min: 1 });\nplot(ta.sma(close, n));'

function fakeStorage(start: Record<string, string> = {}) {
  const data = new Map(Object.entries(start))
  return { data, getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value), removeItem: (key: string) => void data.delete(key) }
}

/** The store and the modules that read it, fresh: no list loaded, storage on. */
async function fresh(start: Record<string, string> = {}) {
  vi.resetModules()
  const storage = fakeStorage(start)
  vi.stubGlobal('localStorage', storage)
  const scripts = await import('./scripts')
  const indicators = await import('./indicators')
  const extras = await import('../indicators/extras')
  return { scripts, indicators, extras, storage }
}

/** A chart as far as the list needs one: its indicators by the names they were added by. */
function fakeChart(names: string[] = []) {
  let list = names.map((name, index) => ({ id: `i${index}`, name }))
  return {
    getIndicators: () => list,
    removeIndicator: vi.fn((id: string) => {
      list = list.filter((entry) => entry.id !== id)
      return true
    }),
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the saved scripts', () => {
  it('load from localStorage under candl-charts.scripts.v1, the last saved first, dropping what is not a script', async () => {
    const stored = [
      { id: 'a', name: 'Older', source: SMA, pane: 'main', updatedAt: 1 },
      { id: 'b', name: '  Newer  ', source: SMA, pane: 'nowhere', updatedAt: 2 },
      { id: '', name: 'No id', source: SMA },
      { id: 'c', name: '', source: SMA },
      { id: 'd', name: 'No code' },
      'junk',
    ]
    const { scripts } = await fresh({ 'candl-charts.scripts.v1': JSON.stringify(stored) })
    expect(scripts.SCRIPTS_KEY).toBe('candl-charts.scripts.v1')
    expect(scripts.getScripts()).toEqual([
      { id: 'b', name: 'Newer', source: SMA, pane: 'separate', updatedAt: 2 },
      { id: 'a', name: 'Older', source: SMA, pane: 'main', updatedAt: 1 },
    ])
  })

  it('saveScript adds one (a new id when none is given) or replaces it, keeps the list in localStorage and tells who listens', async () => {
    const { scripts, storage } = await fresh()
    const heard = vi.fn()
    const off = scripts.watchScripts(heard)
    const first = scripts.saveScript({ name: 'Mine', source: SMA })
    expect(first).toMatchObject({ name: 'Mine', source: SMA, pane: 'separate' })
    expect(first.id).toMatch(/^s\w+/)
    const renamed = scripts.saveScript({ ...first, name: 'Renamed', pane: 'main' })
    expect(renamed.id).toBe(first.id)
    expect(scripts.getScripts().map((script) => script.name)).toEqual(['Renamed'])
    expect(JSON.parse(storage.data.get('candl-charts.scripts.v1')!)).toEqual([expect.objectContaining({ id: first.id, name: 'Renamed', pane: 'main' })])
    expect(heard).toHaveBeenCalledTimes(2)
    off()
    // Names are cut to 80 characters; a script without code isn't one.
    expect([...scripts.saveScript({ name: 'x'.repeat(200), source: SMA }).name]).toHaveLength(80)
    expect(() => scripts.saveScript({ name: 'No code' } as never)).toThrow(TypeError)
    expect(heard).toHaveBeenCalledTimes(2)
  })

  it('removeScript takes it out (false when it was not there); every chart bound to the list loses its indicators of it', async () => {
    const { scripts } = await fresh()
    const kept = scripts.saveScript({ id: 'kept', name: 'Kept', source: SMA })
    const gone = scripts.saveScript({ id: 'gone', name: 'Gone', source: SMA })
    const chart = fakeChart(['script:kept', 'script:gone', 'RSI', 'script:gone'])
    const told = vi.fn()
    const off = scripts.bindScripts(chart as never, { onScriptsChange: told })
    expect(scripts.removeScript(gone.id)).toBe(true)
    expect(scripts.removeScript(gone.id)).toBe(false)
    expect(chart.getIndicators().map((entry) => entry.name)).toEqual(['script:kept', 'RSI'])
    expect(told).toHaveBeenCalledWith([expect.objectContaining({ id: kept.id })])
    off()
  })

  it('a chart can hand in the list and keep it out of localStorage', async () => {
    const { scripts, storage } = await fresh({ 'candl-charts.scripts.v1': JSON.stringify([{ id: 'old', name: 'Old', source: SMA }]) })
    scripts.bindScripts(fakeChart() as never, { storeScripts: false, scripts: [{ id: 'given', name: 'Given', source: SMA, pane: 'main', updatedAt: 5 }] })
    expect(scripts.getScripts().map((script) => script.id)).toEqual(['given'])
    scripts.saveScript({ name: 'More', source: SMA })
    expect(JSON.parse(storage.data.get('candl-charts.scripts.v1')!)).toEqual([expect.objectContaining({ id: 'old' })])
  })

  it('each is an indicator named script:<id>, while it is in the list: over the price or in a pane, its code for the legend\'s { }', async () => {
    const { scripts, indicators, extras } = await fresh()
    scripts.saveScript({ id: 'over', name: 'Over', source: SMA, pane: 'main' })
    expect(indicators.resolveIndicator('script:over')).toMatchObject({ id: 'script:over', placement: 'overlay', params: [] })
    expect(extras.definedIndicator('script:over')).toMatchObject({ label: 'Over', source: SMA, category: 'Custom' })
    expect(indicators.resolveIndicator('script:none')).toBeNull()
    scripts.removeScript('over')
    expect(indicators.resolveIndicator('script:over')).toBeNull()
  })

  it('once the script engine is there, a script has the inputs it declares and the code the workers run', async () => {
    const { scripts, indicators } = await fresh()
    // The engine as this fresh set of modules has it, looking at scripts here (no workers under the tests).
    const declarations = await import('../indicators/scripting/declarations')
    declarations.setDeclarer(declarations.inProcessDeclarer)
    scripts.saveScript({ id: 'inputs', name: 'Inputs', source: SMA })
    const runtime = await import('../indicators/script-runtime')
    scripts.useScriptRuntime(runtime)
    await runtime.whenDeclared(SMA)
    await Promise.resolve()
    const resolved = indicators.resolveIndicator('script:inputs')!
    expect(resolved.params).toEqual([expect.objectContaining({ key: 'length', default: 5 })])
    expect((resolved as { script?: { source: string; hash: string } }).script).toEqual({ source: SMA, hash: expect.any(String) })
    declarations.setDeclarer(null)
  })
})

describe('createScriptIndicator', () => {
  beforeEach(() => setDeclarer(inProcessDeclarer))
  afterEach(() => setDeclarer(null))

  async function setUp() {
    const { scripts } = await fresh()
    const api = await import('./script-api')
    scripts.useScriptRuntime(scriptRuntime)
    const added: Array<{ name: string; options: unknown }> = []
    const chart = { createIndicator: vi.fn((name: string, options: unknown) => (added.push({ name, options }), `uid${added.length}`)) }
    const chrome = { host: { chart, runtime: () => Promise.resolve(true), disposed: () => false, indicators: { runtime: scriptRuntime } } }
    return { scripts, api, chart, chrome: chrome as never, added }
  }

  it('saves the script under its name and adds it, with the inputs given; the same script again is the one already saved', async () => {
    const { scripts, api, chrome, added } = await setUp()
    const id = await api.createScriptIndicator(chrome, SMA, { name: 'Five', params: { length: 7 } })
    expect(id).toBe('uid1')
    const [saved] = scripts.getScripts()
    expect(saved).toMatchObject({ name: 'Five', source: SMA, pane: 'separate' })
    expect(added[0]).toEqual({ name: `script:${saved.id}`, options: { params: { length: 7 } } })
    await api.createScriptIndicator(chrome, SMA, { name: 'Five' })
    expect(scripts.getScripts()).toHaveLength(1)
    expect(added[1].name).toBe(`script:${saved.id}`)
  })

  it('takes its name and place from the script\'s //@name and //@placement when none is given', async () => {
    const { scripts, api, chrome } = await setUp()
    await api.createScriptIndicator(chrome, `//@name Header name\n//@placement overlay\n${SMA}`)
    expect(scripts.getScripts()[0]).toMatchObject({ name: 'Header name', pane: 'main' })
  })

  it('rejects a script that does not compile with a ScriptCompileError saying where, and saves nothing', async () => {
    const { scripts, api, chrome, chart } = await setUp()
    const error = await api.createScriptIndicator(chrome, 'const a = 1;\nplot(close\nconst b = ;').catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(api.ScriptCompileError)
    expect((error as InstanceType<typeof api.ScriptCompileError>).line).toBeGreaterThanOrEqual(2)
    expect((error as Error).message).toMatch(/^Line \d+, column \d+: /)
    expect(scripts.getScripts()).toEqual([])
    expect(chart.createIndicator).not.toHaveBeenCalled()
  })

  it('refuses no code at all, and a chart whose script engine failed to load', async () => {
    const { api, chrome } = await setUp()
    await expect(api.createScriptIndicator(chrome, '   ')).rejects.toThrow(TypeError)
    const broken = { host: { ...(chrome as unknown as { host: object }).host, runtime: () => Promise.resolve(false) } }
    await expect(api.createScriptIndicator(broken as never, SMA)).rejects.toThrow('the script engine failed to load')
  })
})
