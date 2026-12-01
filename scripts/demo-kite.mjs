// npm run demo:kite: the indian-markets package server (its CLI) on 127.0.0.1:8765, next to the
// demo on 127.0.0.1:5190. Kite's redirect URL to register is http://127.0.0.1:8765/kite/callback.
// Ctrl+C stops both.
import { spawn } from 'node:child_process'

const demo = 'http://127.0.0.1:5190'
const children = [
  spawn('npx', ['candl-charts-indian-markets', 'server', '--port', '8765', '--host', '127.0.0.1', '--origins', demo], { stdio: 'inherit' }),
  spawn('npx', ['vite', '--config', 'vite.demo.config.ts', '--host', '127.0.0.1', '--port', '5190', '--strictPort'], { stdio: 'inherit' }),
]
console.log(`Open ${demo}/markets.html?candlKey=<your CANDL_KEY>`)
const stop = () => {
  for (const child of children) child.kill('SIGINT')
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
for (const child of children) child.on('exit', (code) => code && stop())
