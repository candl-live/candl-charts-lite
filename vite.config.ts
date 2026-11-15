import { defineConfig } from 'vite'

// The ES build: the chart itself in candl-charts.js, and what only some charts
// use (the drawing tools, the built-in indicators' scripts and engine) in
// chunks beside it, fetched the first time a chart needs them.
// vite.umd.config.ts makes the single-file UMD build.
export default defineConfig({
  build: {
    lib: { entry: 'src/index.ts', name: 'CandlCharts', fileName: 'candl-charts', formats: ['es'] },
    sourcemap: true,
    rollupOptions: { output: { chunkFileNames: 'chunks/[name]-[hash].js' } },
  },
  worker: { format: 'es' },
})
