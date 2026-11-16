// After the two library builds: tidy dist/ and add what a page that serves the
// files as they are wants.
//  - dist/browser/: the ES build minified (the entry and its chunks, same names),
//    to copy to a site that has no bundler of its own. No source maps.
//  - dist/candl-charts.umd.js: the UMD build under the name a <script> tag expects.
//  - source maps with no file beside them (the inlined worker's) are removed.
import fs from 'node:fs'
import path from 'node:path'
// The minifier Vite itself uses, through Vite: nothing more to install.
import { transformWithEsbuild } from 'vite'

const dist = path.resolve(new URL('../dist', import.meta.url).pathname)

/** Every file under a folder, as paths relative to it. */
function filesIn(folder, base = folder) {
  if (!fs.existsSync(folder)) return []
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name)
    return entry.isDirectory() ? filesIn(full, base) : [path.relative(base, full)]
  })
}

// Maps whose file isn't there.
for (const file of filesIn(dist)) {
  if (file.startsWith('browser' + path.sep) || !file.endsWith('.map')) continue
  if (!fs.existsSync(path.join(dist, file.slice(0, -'.map'.length)))) fs.rmSync(path.join(dist, file))
}
const assets = path.join(dist, 'assets')
if (fs.existsSync(assets) && fs.readdirSync(assets).length === 0) fs.rmdirSync(assets)

// The UMD build again, as .js: the same code, pointing at the same map.
const umd = path.join(dist, 'candl-charts.umd.cjs')
if (fs.existsSync(umd)) fs.copyFileSync(umd, path.join(dist, 'candl-charts.umd.js'))

// The ES build, minified.
const browser = path.join(dist, 'browser')
fs.rmSync(browser, { recursive: true, force: true })
const sources = ['candl-charts.js', ...filesIn(path.join(dist, 'chunks')).filter((file) => file.endsWith('.js')).map((file) => path.join('chunks', file))]
let before = 0
let after = 0
for (const file of sources) {
  const code = fs.readFileSync(path.join(dist, file), 'utf8').replace(/\n\/\/# sourceMappingURL=.*\n?$/, '\n')
  const out = await transformWithEsbuild(code, file, { minify: true, format: 'esm', target: 'es2022', legalComments: 'none', sourcemap: false, loader: 'js' })
  fs.mkdirSync(path.dirname(path.join(browser, file)), { recursive: true })
  fs.writeFileSync(path.join(browser, file), out.code)
  before += code.length
  after += out.code.length
}
console.log(`dist/browser/: ${sources.length} files, ${Math.round(after / 1000)} kB (the ES build is ${Math.round(before / 1000)} kB)`)
