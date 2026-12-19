import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { PROJECT_ROOT } from '../helpers/project-root.ts'

const apiPackagePath = resolve(PROJECT_ROOT, 'apps/api/package.json')
const apiPackage = JSON.parse(readFileSync(apiPackagePath, 'utf8')) as {
  scripts: Record<string, string>
}

// The root .env is read only by these scripts, so a plain "node dist/main.js" would ignore it.
test.each(['start:local', 'db:migrate:local'])('%s loads the root .env if it exists', (script) => {
  expect(apiPackage.scripts[script]).toContain('--env-file-if-exists=../../.env')
})
