// A static server for the browser tests and the load-time measurement: serves
// this package's folder and gzips text, as a real host would.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const ROOT = path.resolve(new URL('../..', import.meta.url).pathname)
const PORT = Number(process.env.PORT ?? 5520)
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.map': 'application/json', '.css': 'text/css' }
const zipped = new Map()

http.createServer((request, response) => {
  const file = path.join(ROOT, decodeURIComponent((request.url ?? '/').split('?')[0]))
  if (!file.startsWith(ROOT)) {
    response.writeHead(403)
    return response.end()
  }
  fs.readFile(file, (error, body) => {
    if (error) {
      response.writeHead(404)
      return response.end()
    }
    const type = TYPES[path.extname(file)] ?? 'application/octet-stream'
    const gzip = /gzip/.test(request.headers['accept-encoding'] ?? '') && type !== 'application/octet-stream'
    const key = `${file}:${body.length}`
    if (gzip && !zipped.has(key)) zipped.set(key, zlib.gzipSync(body, { level: 6 }))
    const out = gzip ? zipped.get(key) : body
    response.writeHead(200, { 'content-type': type, 'cache-control': 'no-store', 'content-length': out.length, ...(gzip ? { 'content-encoding': 'gzip' } : {}) })
    response.end(out)
  })
}).listen(PORT, '127.0.0.1', () => console.log(`serving ${ROOT} on http://127.0.0.1:${PORT}`))
