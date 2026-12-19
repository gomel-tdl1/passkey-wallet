import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

const projectRoot = resolve(import.meta.dirname, '../..')

// git check-ignore exits 0 when the path is ignored and 1 when it is not.
// Only this repository's rules count, even for tracked files, so the developer's global ignore file is off.
function ignoreStatus(path: string): number | null {
  return spawnSync(
    'git',
    ['-c', 'core.excludesFile=/dev/null', 'check-ignore', '--no-index', '--quiet', path],
    { cwd: projectRoot },
  ).status
}

test.each([
  '.env',
  '.env.local',
  '.env.production',
  'apps/api/.env.development.local',
  'apps/web/.env',
])('git ignores %s', (path) => {
  expect(ignoreStatus(path)).toBe(0)
})

test.each(['env.example', 'apps/api/env.example'])('git does not ignore %s', (path) => {
  expect(ignoreStatus(path)).toBe(1)
})
