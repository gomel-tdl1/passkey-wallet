import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts', '{apps,packages,labs}/*/tests/**/*.test.ts'],
    // Playwright runs tests/e2e; Hardhat runs the contract tests.
    exclude: ['**/node_modules/**', 'tests/e2e/**', 'packages/contracts/**'],
  },
})
