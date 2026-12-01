import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Every test file talks to the same MongoDB database, so run files one after another.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
    setupFiles: ['test/setup.ts'],
  },
})
