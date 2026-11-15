// After a build: what every page downloads (the entry file and the chunks it
// imports statically) must not hold the drawing tools, the built-in indicator
// scripts, the script engine or its parser; those belong in chunks fetched
// when a chart uses them. Fails the build when one is back in, or past the budget.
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
const BUDGET_GZIP = 110 * 1024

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

const files = [...staticGraph('candl-charts.js')]
const found = []
let raw = 0
let gzip = 0
for (const file of files) {
  const body = fs.readFileSync(path.join(dist, file))
  raw += body.length
  gzip += zlib.gzipSync(body).length
  const map = JSON.parse(fs.readFileSync(path.join(dist, `${file}.map`), 'utf8'))
  for (const source of map.sources) for (const [pattern, what] of heavy) if (pattern.test(source)) found.push(`${what}: ${source} (in ${file})`)
}
const summary = `${files.join(' + ')}: ${Math.round(raw / 1024)} KB, ${Math.round(gzip / 1024)} KB gzip`
if (found.length > 0 || gzip > BUDGET_GZIP) {
  console.error(`What every page downloads is ${summary} (budget ${BUDGET_GZIP / 1024} KB gzip)${found.length ? ', and holds:\n  ' + found.slice(0, 25).join('\n  ') : ''}`)
  process.exit(1)
}
console.log(`what every page downloads: ${summary}; no drawing tools or indicator scripts in it`)
