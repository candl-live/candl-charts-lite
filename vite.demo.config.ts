import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// The demo page imports the built library (../dist/candl-charts.js) so any static
// file server can open it; here that import is served from the source instead.
export default defineConfig({
  root: 'demo',
  resolve: {
    alias: [{ find: /^\.\.\/dist\/candl-charts\.js$/, replacement: fileURLToPath(new URL('./src/index.ts', import.meta.url)) }],
  },
})
