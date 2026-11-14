import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    lib: { entry: 'src/index.ts', name: 'CandlCharts', fileName: 'candl-charts', formats: ['es', 'umd'] },
    sourcemap: true,
    // One file per format: nothing to fetch from beside the library at run time.
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
  worker: { format: 'es' },
})
