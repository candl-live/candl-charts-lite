// After `tsc -p tsconfig.build.json`: makes the declarations a package can ship.
//  - Only what index.d.ts reaches is kept (no test helpers, no internals nothing public names).
//  - Relative imports get their file extension, so they resolve under
//    "moduleResolution": "node16"/"nodenext" as well as "bundler".
//  - dist/types-cjs/ is the same tree as .d.cts files, for require().
import fs from 'node:fs'
import path from 'node:path'

const dist = path.resolve(new URL('../dist', import.meta.url).pathname)
const types = path.join(dist, 'types')
const cjs = path.join(dist, 'types-cjs')
const SPECIFIER = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[^'"]*|\.{1,2})\2/g

/** The declaration file a relative import names, as a path from dist/types (or null). */
function resolve(from, specifier) {
  const target = path.join(path.dirname(from), specifier)
  if (fs.existsSync(path.join(types, `${target}.d.ts`))) return `${target}.d.ts`
  if (fs.existsSync(path.join(types, target, 'index.d.ts'))) return path.join(target, 'index.d.ts')
  return null
}

const entry = 'index.d.ts'
if (!fs.existsSync(path.join(types, entry))) throw new Error('dist/types/index.d.ts is missing: run tsc -p tsconfig.build.json first')

// What the entry reaches.
const reached = new Map()
const queue = [entry]
while (queue.length > 0) {
  const file = queue.pop()
  if (reached.has(file)) continue
  const code = fs.readFileSync(path.join(types, file), 'utf8')
  reached.set(file, code)
  for (const match of code.matchAll(SPECIFIER)) {
    const target = resolve(file, match[3])
    if (!target) throw new Error(`${file} imports "${match[3]}", which has no declaration file`)
    queue.push(target)
  }
}

/** A file's code with each relative import naming its file, ending in `extension`. */
function rewritten(file, code, extension) {
  return code.replace(SPECIFIER, (_all, lead, quote, specifier) => {
    const target = resolve(file, specifier)
    let relative = path.relative(path.dirname(file), target).split(path.sep).join('/').replace(/\.d\.ts$/, extension)
    if (!relative.startsWith('.')) relative = `./${relative}`
    return `${lead}${quote}${relative}${quote}`
  })
}

// Worked out while the whole tree is still there to resolve against, then written to empty folders.
const outputs = [...reached].flatMap(([file, code]) => [
  [path.join(types, file), rewritten(file, code, '.js')],
  [path.join(cjs, file.replace(/\.d\.ts$/, '.d.cts')), rewritten(file, code, '.cjs')],
])
fs.rmSync(types, { recursive: true, force: true })
fs.rmSync(cjs, { recursive: true, force: true })
for (const [file, code] of outputs) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, code)
}
const bytes = [...reached.values()].reduce((sum, code) => sum + code.length, 0)
console.log(`dist/types/: ${reached.size} declaration files, ${Math.round(bytes / 1000)} kB (and the same again as .d.cts in dist/types-cjs/)`)
