import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// The demo imports the package by name. A static server resolves that with the
// page's import map (the built library); here it is the source.
export default defineConfig({
  root: 'demo',
  resolve: {
    alias: [{ find: /^candl-charts$/, replacement: fileURLToPath(new URL('./src/index.ts', import.meta.url)) }],
  },
})
