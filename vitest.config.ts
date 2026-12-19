import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import swc from 'unplugin-swc'
import { defineConfig } from 'vitest/config'

// Same file names as tools/check-test-placement.ts, so an accepted test is never skipped.
const testFile = '**/*.{test,spec}.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'

// Playwright runs tests/e2e; Hardhat runs the contract tests.
const excluded = ['**/node_modules/**', 'tests/e2e/**', 'packages/contracts/**']

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'default',
          include: [`tests/${testFile}`, `{apps,packages,labs}/*/tests/${testFile}`],
          exclude: [...excluded, 'apps/api/tests/**', 'apps/web/tests/**'],
        },
      },
      {
        // NestJS needs decorator metadata, which Vite's esbuild does not emit. SWC does.
        plugins: [
          swc.vite({
            tsconfigFile: resolve(import.meta.dirname, 'apps/api/tsconfig.json'),
            module: { type: 'es6' },
          }),
        ],
        test: {
          name: 'api',
          include: [`apps/api/tests/${testFile}`],
          exclude: excluded,
          // Each test starts an in-memory Postgres and runs its migrations, which takes seconds on CI.
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
      {
        // The page's components render in jsdom. The real browser runs in the contracts package's test.
        plugins: [react()],
        test: {
          name: 'web',
          environment: 'jsdom',
          include: [`apps/web/tests/${testFile}`],
          exclude: excluded,
        },
        resolve: { tsconfigPaths: true },
      },
    ],
  },
})
