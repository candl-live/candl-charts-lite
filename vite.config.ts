import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    lib: { entry: 'src/index.ts', name: 'CandlCharts', fileName: 'candl-charts', formats: ['es', 'umd'] },
    sourcemap: true,
  },
})
