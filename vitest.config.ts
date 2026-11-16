import { defineConfig } from 'vitest/config'
import { version } from './package.json'

export default defineConfig({
  define: { __CANDL_CHARTS_VERSION__: JSON.stringify(version) },
  test: { include: ['src/**/*.test.ts'], setupFiles: ['test/setup.ts'] },
})
