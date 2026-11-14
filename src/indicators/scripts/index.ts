/**
 * Built-in indicators. Every `*.js` file in this folder is one, picked up
 * automatically: its file name is its id, and its `//@version` header is its
 * version. The version goes up whenever the shipped source changes, so a
 * user's edited copy can tell it was made from an older original (and
 * __fixtures__/builtin-versions.json pins both, see overrides.test.ts).
 * Ids match the old TS defs, so stored instances and layout templates need no migration.
 */
const files = import.meta.glob<string>('./*.js', { query: '?raw', import: 'default', eager: true })

export interface BuiltinScript {
  id: string
  version: number
  source: string
}

// The original 22 keep their menu position; everything else follows by id.
// The Built-ins tab has its own order, most used first (see ../popularity.ts).
const LEGACY_ORDER = [
  'volume', 'sma', 'ema', 'wma', 'hma', 'bollinger', 'keltner', 'donchian', 'supertrend', 'vwap',
  'rsi', 'macd', 'stochastic', 'cci', 'williamsr', 'roc', 'mfi', 'ao', 'adx', 'atr', 'obv', 'cvd',
]

function scriptVersion(id: string, source: string): number {
  const match = /^[ \t]*\/\/@version[ \t]+(\d+)/m.exec(source)
  if (!match) throw new Error(`Built-in script ${id}.js has no //@version header.`)
  return Number(match[1])
}

export const BUILTIN_SCRIPTS: readonly BuiltinScript[] = Object.entries(files)
  .map(([path, source]) => {
    const id = path.replace(/^\.\//, '').replace(/\.js$/, '')
    return { id, version: scriptVersion(id, source), source }
  })
  .sort((a, b) => {
    const ra = LEGACY_ORDER.indexOf(a.id)
    const rb = LEGACY_ORDER.indexOf(b.id)
    if (ra >= 0 || rb >= 0) return (ra < 0 ? Infinity : ra) - (rb < 0 ? Infinity : rb)
    return a.id.localeCompare(b.id)
  })
