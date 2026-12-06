// After a build: what every page downloads (the entry file and the chunks it
// imports statically) must not hold the drawing tools, the built-in indicator
// scripts, the script engine or its parser; those belong in chunks fetched
// when a chart uses them. Fails the build when one is back in, or when the
// entry, a chunk fetched later or the UMD file is past its budget.
// Sizes are in kB (1000 bytes), gzipped, as the build and the README write them.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const dist = new URL('../dist/', import.meta.url).pathname
const heavy = [
  [/src\/drawings\/(drawing-layer|tools)\//, 'the drawing tools'],
  [/src\/indicators\/scripts\//, 'the built-in indicator scripts'],
  [/src\/indicators\/scripting\/(engine|worker|pool|stdlib)/, 'the script engine'],
  [/node_modules\/acorn\//, 'the script parser'],
]
/** kB gzip, of the readable build (the minified one in dist/browser is about a quarter smaller). 108 until the
 *  loader's time limit, saving and restoring, the page's language and the overlay canvas joined the core; 113 until
 *  the chart's hooks for the usage counts did (the counting itself is a chunk fetched later). */
const ENTRY_BUDGET = 114
/** Chunks fetched when a chart uses them, by name (without the hash); any other chunk gets OTHER_CHUNK_BUDGET. */
const CHUNK_BUDGETS = { 'drawing-feature': 115, 'script-runtime': 115, acorn: 45 }
const OTHER_CHUNK_BUDGET = 15
const UMD_BUDGET = 430

const gzipKb = (body) => zlib.gzipSync(body).length / 1000
const kb = (value) => `${Math.round(value)} kB`

/** The entry and every chunk reachable from it by static imports. */
function staticGraph(file, seen = new Set()) {
  if (seen.has(file)) return seen
  seen.add(file)
  const code = fs.readFileSync(path.join(dist, file), 'utf8')
  for (const match of code.matchAll(/(?:^|[;\n}])\s*(?:import|export)\s*(?:[^'";]*?\s*from\s*)?["'](\.{1,2}\/[^"']+)["']/g)) {
    staticGraph(path.normalize(path.join(path.dirname(file), match[1])), seen)
  }
  return seen
}

const problems = []
const files = [...staticGraph('candl-charts.js')]
let raw = 0
let gzip = 0
let mapped = 0
for (const file of files) {
  const body = fs.readFileSync(path.join(dist, file))
  raw += body.length
  gzip += gzipKb(body)
  // Without source maps (a build that turned them off) only the sizes are checked.
  const mapFile = path.join(dist, `${file}.map`)
  if (!fs.existsSync(mapFile)) continue
  mapped += 1
  const map = JSON.parse(fs.readFileSync(mapFile, 'utf8'))
  for (const source of map.sources ?? []) for (const [pattern, what] of heavy) if (pattern.test(source)) problems.push(`${what} in what every page downloads: ${source} (in ${file})`)
}
const summary = `${files.join(' + ')}: ${kb(raw / 1000)}, ${kb(gzip)} gzip`
if (gzip > ENTRY_BUDGET) problems.push(`what every page downloads is ${kb(gzip)} gzip, past its ${ENTRY_BUDGET} kB budget`)

const later = []
for (const file of fs.readdirSync(path.join(dist, 'chunks'))) {
  if (!file.endsWith('.js') || files.includes(path.join('chunks', file))) continue
  const name = file.replace(/-[\w-]{8}\.js$/, '')
  const budget = CHUNK_BUDGETS[name] ?? OTHER_CHUNK_BUDGET
  const size = gzipKb(fs.readFileSync(path.join(dist, 'chunks', file)))
  later.push(`${name} ${kb(size)}`)
  if (size > budget) problems.push(`the ${name} chunk is ${kb(size)} gzip, past its ${budget} kB budget`)
}
const umdFile = path.join(dist, 'candl-charts.umd.cjs')
let umd = ''
if (fs.existsSync(umdFile)) {
  const size = gzipKb(fs.readFileSync(umdFile))
  umd = `; the UMD file: ${kb(size)} gzip`
  if (size > UMD_BUDGET) problems.push(`the UMD file is ${kb(size)} gzip, past its ${UMD_BUDGET} kB budget`)
}

// The usage counts (src/core/telemetry.ts): the id scripts/postinstall.mjs replaces is in each build, written out in full.
const BUILT_ID = 'cik_00000000-0000-0000-0000-000000000000'
const holdsId = (folder) => fs.existsSync(folder) && fs.readdirSync(folder).some((file) => file.endsWith('.js') && fs.readFileSync(path.join(folder, file), 'utf8').includes(BUILT_ID))
if (!holdsId(dist) && !holdsId(path.join(dist, 'chunks'))) problems.push('the ES build lacks the install id scripts/postinstall.mjs replaces')
if (fs.existsSync(umdFile) && !fs.readFileSync(umdFile, 'utf8').includes(BUILT_ID)) problems.push('the UMD file lacks the install id scripts/postinstall.mjs replaces')
if (fs.existsSync(path.join(dist, 'browser')) && !holdsId(path.join(dist, 'browser')) && !holdsId(path.join(dist, 'browser', 'chunks'))) problems.push('the minified build lacks the install id scripts/postinstall.mjs replaces')

if (problems.length > 0) {
  console.error(`The build is not as it should be (what every page downloads is ${summary}):\n  ${problems.slice(0, 30).join('\n  ')}`)
  process.exit(1)
}
const checked = mapped === files.length ? 'no drawing tools or indicator scripts in it' : 'sizes only: no source maps to look inside'
console.log(`what every page downloads: ${summary}; ${checked}\nfetched when used (gzip): ${later.join(', ')}${umd}`)
