import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, test } from 'vitest'

const projectRoot = resolve(import.meta.dirname, '../..')
const readmePath = resolve(projectRoot, 'README.md')
const workspaceFolders = ['apps', 'packages', 'labs']

// pnpm commands that are built into pnpm, so they are not scripts in a package.json.
const BUILT_IN_PNPM_COMMANDS = ['install', 'exec', 'dlx']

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

// "pnpm --filter <package> <script>" or "pnpm <script>", as written in the README.
function pnpmMentions(readme: string): string[] {
  const matches = readme.matchAll(/pnpm (?:--filter (\S+) )?([a-z][\w:-]*)/g)
  const commands = [...matches].map(([, filter, script = '']) =>
    filter === undefined ? script : `--filter ${filter} ${script}`,
  )
  return [...new Set(commands)].filter(
    (command) => !BUILT_IN_PNPM_COMMANDS.includes(command.split(' ').pop() ?? ''),
  )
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
  expect(readReadme()).toContain(name)
})

test.each(pnpmMentions(readReadme()))('the README command "pnpm %s" exists', (command) => {
  expect(scriptExists(command)).toBe(true)
})
