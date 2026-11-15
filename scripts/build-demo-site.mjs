// Makes demo-site/: the demo as a folder any static host can serve by itself
// (the page, its script and sample data, and the built library beside them).
// Run after a build: `npm run demo:site`.
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(new URL('..', import.meta.url).pathname)
const out = path.join(root, 'demo-site')
fs.rmSync(out, { recursive: true, force: true })
fs.mkdirSync(path.join(out, 'lib', 'chunks'), { recursive: true })

// The page: the same as demo/index.html, with the library beside it rather than in ../dist.
const page = fs.readFileSync(path.join(root, 'demo', 'index.html'), 'utf8')
if (!page.includes('"../dist/candl-charts.js"')) throw new Error('demo/index.html no longer points at ../dist/candl-charts.js')
fs.writeFileSync(path.join(out, 'index.html'), page.replace('"../dist/candl-charts.js"', '"./lib/candl-charts.js"'))
for (const file of ['main.js', 'sample-ohlcv.json']) fs.copyFileSync(path.join(root, 'demo', file), path.join(out, file))

// The library, without its source maps.
const withoutMap = (code) => code.replace(/\n\/\/# sourceMappingURL=.*\n?$/, '\n')
fs.writeFileSync(path.join(out, 'lib', 'candl-charts.js'), withoutMap(fs.readFileSync(path.join(root, 'dist', 'candl-charts.js'), 'utf8')))
for (const file of fs.readdirSync(path.join(root, 'dist', 'chunks'))) {
  if (file.endsWith('.js')) fs.writeFileSync(path.join(out, 'lib', 'chunks', file), withoutMap(fs.readFileSync(path.join(root, 'dist', 'chunks', file), 'utf8')))
}
// Served as it is: no site generator in between.
fs.writeFileSync(path.join(out, '.nojekyll'), '')
const size = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((sum, entry) => sum + (entry.isDirectory() ? size(path.join(dir, entry.name)) : fs.statSync(path.join(dir, entry.name)).size), 0)
console.log(`demo-site/: ${Math.round(size(out) / 1024)} KB`)
