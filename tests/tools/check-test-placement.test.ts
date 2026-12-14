import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { findMisplacedTests } from '../../tools/check-test-placement.ts'

describe('findMisplacedTests', () => {
  test('flags tests next to source code', () => {
    expect(
      findMisplacedTests([
        'apps/api/src/scam/decide.test.ts',
        'apps/web/src/Send.spec.tsx',
        'packages/contracts/contracts/Wallet.t.sol',
        'apps/api/src/__tests__/helper.ts',
      ]),
    ).toHaveLength(4)
  })

  test('accepts tests inside tests folders, and ordinary files', () => {
    expect(
      findMisplacedTests([
        'tests/tools/check-test-placement.test.ts',
        'apps/api/tests/scam/decide.test.ts',
        'packages/contracts/tests/Wallet.t.sol',
        'apps/api/src/scam/decide.ts',
        'docs/specs/000-harness/spec.md',
      ]),
    ).toEqual([])
  })

  test('does not accept a tests folder inside src', () => {
    expect(findMisplacedTests(['apps/api/src/tests/a.test.ts'])).toEqual([
      'apps/api/src/tests/a.test.ts',
    ])
  })
})

describe('command', () => {
  const script = resolve(import.meta.dirname, '../../tools/check-test-placement.ts')
  let repo: string

  const git = (...args: string[]) => execFileSync('git', args, { cwd: repo })
  const write = (path: string, content = '') => {
    mkdirSync(dirname(join(repo, path)), { recursive: true })
    writeFileSync(join(repo, path), content)
  }
  const run = () => spawnSync(process.execPath, [script], { cwd: repo, encoding: 'utf8' })

  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), 'test-placement-'))
    git('init', '--quiet')
  })

  afterEach(() => {
    rmSync(repo, { recursive: true, force: true })
  })

  test('reports an uncommitted misplaced test', () => {
    write('apps/api/src/мой тест.test.ts')

    const result = run()

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('apps/api/src/мой тест.test.ts')
  })

  test('reports a misplaced test that git already tracks', () => {
    write('apps/api/src/a.test.ts')
    git('add', '.')

    const result = run()

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('apps/api/src/a.test.ts')
  })

  test('ignores a deleted test', () => {
    write('apps/api/src/a.test.ts')
    git('add', '.')
    git('config', 'user.name', 'test')
    git('config', 'user.email', 'test@example.com')
    git('config', 'commit.gpgsign', 'false')
    git('commit', '--quiet', '-m', 'add')
    rmSync(join(repo, 'apps/api/src/a.test.ts'))

    const result = run()

    expect(result.stderr).toBe('')
    expect(result.status).toBe(0)
  })

  test('ignores files excluded by git', () => {
    write('.gitignore', 'dist/\n')
    write('dist/a.test.ts')

    const result = run()

    expect(result.stderr).toBe('')
    expect(result.status).toBe(0)
  })
})
