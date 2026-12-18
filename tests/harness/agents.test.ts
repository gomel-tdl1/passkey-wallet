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

function readAgent(agent: string): { header: string; instructions: string } {
  const text = readFileSync(resolve(agentsFolder, `${agent}.md`), 'utf8')
  const [, header = '', instructions = ''] = /^---\n(.*?)\n---\n(.*)$/s.exec(text) ?? []
  return { header, instructions: instructions.trim() }
}

function readFields(agent: string): Record<string, string> {
  return Object.fromEntries(
    readAgent(agent)
      .header.trim()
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

test.each(['orchestrator', 'editor', 'spec-reviewer', 'code-reviewer'])(
  '%s has the description and instructions Claude Code needs',
  (agent) => {
    expect(readFields(agent).description).toBeTruthy()
    expect(readAgent(agent).instructions).not.toBe('')
  },
)

test('orchestrator has exactly the agreed tools', () => {
  expect(readFields('orchestrator').tools).toBe(
    'Agent(editor, spec-reviewer, code-reviewer), SendMessage, Read, Grep, Glob, Edit, Write, Bash, AskUserQuestion',
  )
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

test.each(['orchestrator', 'editor', 'spec-reviewer', 'code-reviewer'])(
  '%s has a description that is safe in YAML',
  (agent) => {
    expect(readFields(agent).description).not.toMatch(/: | #/)
  },
)

test.each(['editor', 'code-reviewer'])(
  '%s applies the code quality rules from CLAUDE.md',
  (agent) => {
    const claude = readFileSync(resolve(claudeFolder, '../CLAUDE.md'), 'utf8')

    expect(claude).toContain('\n## Code quality\n')
    expect(readAgent(agent).instructions).toContain('`## Code quality`')
  },
)

test('env files are blocked', () => {
  const settings = JSON.parse(readFileSync(resolve(claudeFolder, 'settings.json'), 'utf8'))

  expect(settings.permissions.deny).toEqual([
    'Read(**/.env)',
    'Read(**/.env.*)',
    'Edit(**/.env)',
    'Edit(**/.env.*)',
  ])
})
