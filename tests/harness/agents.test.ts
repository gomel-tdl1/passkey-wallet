import { readdirSync, readFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { expect, test } from 'vitest'

const claudeFolder = resolve(import.meta.dirname, '../../.claude')
const agentsFolder = resolve(claudeFolder, 'agents')

function agentNames(): string[] {
  return readdirSync(agentsFolder)
    .map((file) => basename(file, '.md'))
    .sort()
}

function readFields(agent: string): Record<string, string> {
  const text = readFileSync(resolve(agentsFolder, `${agent}.md`), 'utf8')
  const header = text.split(/^---$/m)[1] ?? ''
  return Object.fromEntries(
    header
      .trim()
      .split('\n')
      .map((line) => {
        const colon = line.indexOf(':')
        return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()]
      }),
  )
}

test('each agent uses the agreed model', () => {
  const models = Object.fromEntries(agentNames().map((name) => [name, readFields(name).model]))

  expect(models).toEqual({
    orchestrator: 'opus',
    editor: 'haiku',
    'spec-reviewer': 'sonnet',
    'code-reviewer': 'opus',
  })
})

test('each agent name matches its file name', () => {
  const names = agentNames()

  expect(names).toHaveLength(4)
  expect(names.map((name) => readFields(name).name)).toEqual(names)
})

test('orchestrator can start exactly the other three agents', () => {
  const allowed = /Agent\(([^)]*)\)/.exec(readFields('orchestrator').tools ?? '')?.[1]

  expect(allowed?.split(', ').sort()).toEqual(agentNames().filter((n) => n !== 'orchestrator'))
})

test('orchestrator can continue an agent', () => {
  expect(readFields('orchestrator').tools?.split(', ')).toContain('SendMessage')
})

test.each(['spec-reviewer', 'code-reviewer'])('%s has no editing or agent tools', (reviewer) => {
  expect(readFields(reviewer).tools).toBe('Read, Grep, Glob, Bash')
})

test('editor cannot start agents', () => {
  expect(readFields('editor').disallowedTools).toBe('Agent')
})

test('env files are blocked and the example is not', () => {
  const settings = JSON.parse(readFileSync(resolve(claudeFolder, 'settings.json'), 'utf8'))

  expect(settings.permissions.deny).toEqual(['Read(**/.env)', 'Read(**/.env.local)'])
})
