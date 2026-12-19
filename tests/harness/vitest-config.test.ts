import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { PROJECT_ROOT as projectRoot } from '../helpers/project-root.ts'

let root: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'vitest-config-'))
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

function listTestFiles(files: string[]): string[] {
  for (const file of files) {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), '')
  }
  const vitest = join(projectRoot, 'node_modules/vitest/vitest.mjs')
  const config = join(projectRoot, 'vitest.config.ts')
  const args = [vitest, 'list', '--filesOnly', '--root', root, '--config', config]
  const { stdout } = spawnSync(process.execPath, args, { encoding: 'utf8' })
  return files.filter((file) => stdout.includes(file))
}

test('runs every kind of test file the placement check accepts', () => {
  const files = [
    'tests/tools/a.test.ts',
    'tests/tools/b.spec.ts',
    'apps/web/tests/Send.test.tsx',
    'apps/api/tests/c.test.mts',
    'packages/shared/tests/d.spec.js',
    'labs/post-quantum/tests/e.test.ts',
  ]

  expect(listTestFiles(files)).toEqual(files)
})

test('leaves Playwright and Hardhat tests to their own runners', () => {
  const files = ['tests/e2e/send.spec.ts', 'packages/contracts/tests/Wallet.test.ts']

  expect(listTestFiles([...files, 'tests/a.test.ts'])).toEqual(['tests/a.test.ts'])
})
