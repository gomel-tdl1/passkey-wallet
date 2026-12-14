import { defineConfig } from 'vitest/config'

// Same file names as tools/check-test-placement.ts, so an accepted test is never skipped.
const testFile = '**/*.{test,spec}.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'

export default defineConfig({
  test: {
    include: [`tests/${testFile}`, `{apps,packages,labs}/*/tests/${testFile}`],
    // Playwright runs tests/e2e; Hardhat runs the contract tests.
    exclude: ['**/node_modules/**', 'tests/e2e/**', 'packages/contracts/**'],
  },
})
