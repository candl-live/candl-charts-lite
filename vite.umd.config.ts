import { defineConfig } from 'vite'

// The UMD build, for a plain <script> tag: one file with everything in it
// (a UMD file can't fetch chunks). Runs after the ES build, into the same folder.
export default defineConfig({
  build: {
    lib: { entry: 'src/index.ts', name: 'CandlCharts', fileName: 'candl-charts', formats: ['umd'] },
    sourcemap: true,
    emptyOutDir: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
  worker: { format: 'es' },
})
