import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { PROJECT_ROOT } from '../helpers/project-root.ts'
import {
  BUILT_IN_PNPM_COMMANDS,
  documentsSetting,
  type PnpmCommand,
  parsePnpmCommands,
} from '../helpers/readme-commands.ts'
import { workspacePackages } from '../helpers/workspace.ts'

const readmePath = resolve(PROJECT_ROOT, 'README.md')

function readReadme(): string {
  return existsSync(readmePath) ? readFileSync(readmePath, 'utf8') : ''
}

function envNames(): string[] {
  const envExample = readFileSync(resolve(PROJECT_ROOT, 'env.example'), 'utf8')
  return [...envExample.matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map((match) => match[1] ?? '')
}

// The commands the README runs as package scripts. Built-in pnpm commands such as install are not.
function scriptCommands(): PnpmCommand[] {
  return parsePnpmCommands(readReadme()).filter(
    (command) => !BUILT_IN_PNPM_COMMANDS.includes(command.script),
  )
}

function commandLabel({ filter, script }: PnpmCommand): string {
  return filter === undefined ? script : `--filter ${filter} ${script}`
}

// A command without --filter runs in the root package, whose folder is '.'.
function scriptExists({ filter, script }: PnpmCommand): boolean {
  const owner = workspacePackages().find((pkg) =>
    filter === undefined ? pkg.folder === '.' : pkg.name === filter,
  )
  return Object.hasOwn(owner?.scripts ?? {}, script)
}

test('the README says running the wallet never needs the deployment key', () => {
  expect(readReadme()).toMatch(/deployment key/i)
})

test('the README warns not to paste a key or .env contents into an issue or log', () => {
  expect(readReadme()).toMatch(/never paste/i)
})

test('the README says --env-file does not override variables already set in the shell', () => {
  expect(readReadme()).toMatch(/already (exported|set)/i)
})

test('there is a README at the root', () => {
  expect(existsSync(readmePath)).toBe(true)
})

test.each(envNames())('the README documents the %s setting', (name) => {
  expect(documentsSetting(readReadme(), name)).toBe(true)
})

test.each(scriptCommands().map((command) => [commandLabel(command), command] as const))(
  'the README command "pnpm %s" exists',
  (_label, command) => {
    expect(scriptExists(command)).toBe(true)
  },
)
