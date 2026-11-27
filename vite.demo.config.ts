import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { version } from './package.json'

// The demo imports the package by name. A static server resolves that with the
// page's import map (the built library); here it is the source.
export default defineConfig({
  root: 'demo',
  define: { __CANDL_CHARTS_VERSION__: JSON.stringify(version) },
  resolve: {
    alias: [{ find: /^candl-charts-lite$/, replacement: fileURLToPath(new URL('./src/index.ts', import.meta.url)) }],
  },
})
