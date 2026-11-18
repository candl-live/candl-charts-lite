import { defineConfig } from 'vite'
import { version } from './package.json'

// The UMD build, for a plain <script> tag: one file with everything in it
// (a UMD file can't fetch chunks). Runs after the ES build, into the same folder.
export default defineConfig({
  // The version index.ts exports: the package's own.
  define: { __CANDL_CHARTS_VERSION__: JSON.stringify(version) },
  build: {
    lib: { entry: 'src/index.ts', name: 'CandlCharts', fileName: 'candl-charts', formats: ['umd'] },
    sourcemap: 'hidden',
    emptyOutDir: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
  worker: { format: 'es' },
})
