import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, test } from 'vitest'
import {
  BUILT_IN_PNPM_COMMANDS,
  documentsSetting,
  parsePnpmCommands,
} from '../helpers/readme-commands.ts'

const projectRoot = resolve(import.meta.dirname, '../..')
const readmePath = resolve(projectRoot, 'README.md')
const workspaceFolders = ['apps', 'packages', 'labs']

type PackageJson = { name: string; scripts?: Record<string, string> }

function readReadme(): string {
  return existsSync(readmePath) ? readFileSync(readmePath, 'utf8') : ''
}

function envNames(): string[] {
  const envExample = readFileSync(resolve(projectRoot, 'env.example'), 'utf8')
  return [...envExample.matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map((match) => match[1] ?? '')
}

// The root package and every package in apps/, packages/ and labs/.
function packageJsons(): PackageJson[] {
  const folders = ['.', ...workspaceFolders.flatMap((folder) => listSubfolders(folder))]
  return folders
    .map((folder) => resolve(projectRoot, folder, 'package.json'))
    .filter((file) => existsSync(file))
    .map((file) => JSON.parse(readFileSync(file, 'utf8')) as PackageJson)
}

function listSubfolders(folder: string): string[] {
  const path = resolve(projectRoot, folder)
  if (!existsSync(path)) return []
  return readdirSync(path).map((name) => join(folder, name))
}

// "pnpm --filter <package> <script>" or "pnpm <script>", as written in the README's code.
function pnpmMentions(readme: string): string[] {
  const commands = parsePnpmCommands(readme)
    .filter((command) => !BUILT_IN_PNPM_COMMANDS.includes(command.script))
    .map((command) =>
      command.filter === undefined
        ? command.script
        : `--filter ${command.filter} ${command.script}`,
    )
  return [...new Set(commands)]
}

function scriptExists(command: string): boolean {
  const filter = command.match(/^--filter (\S+) /)
  const script = command.replace(/^--filter \S+ /, '')
  const owner = filter ? packageJsons().find((pkg) => pkg.name === filter[1]) : rootPackage()
  return owner?.scripts?.[script] !== undefined
}

function rootPackage(): PackageJson {
  return JSON.parse(readFileSync(resolve(projectRoot, 'package.json'), 'utf8')) as PackageJson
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

test.each(pnpmMentions(readReadme()))('the README command "pnpm %s" exists', (command) => {
  expect(scriptExists(command)).toBe(true)
})
