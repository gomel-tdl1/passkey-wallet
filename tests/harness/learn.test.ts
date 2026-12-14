import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

const learnFolder = resolve(import.meta.dirname, '../../docs/learn')
const sections = [
  'In one minute',
  'Why we need it',
  'Why this and not something else',
  'How it works',
  'How we use it',
  'What can go wrong',
  'Try it yourself',
  'Check yourself',
  'Learn more',
]

const pages = readdirSync(learnFolder).filter(
  (file) => file.endsWith('.md') && file !== 'README.md',
)

test('there is a template and at least one page', () => {
  expect(pages).toContain('_template.md')
  expect(pages.length).toBeGreaterThan(1)
})

test.each(pages)('%s has every section, in order', (page) => {
  const text = readFileSync(resolve(learnFolder, page), 'utf8')
  const headings = [...text.matchAll(/^## (.+)$/gm)].map((match) => match[1])

  expect(headings).toEqual(sections)
})

test('the index links to every page', () => {
  const index = readFileSync(resolve(learnFolder, 'README.md'), 'utf8')

  for (const page of pages.filter((file) => file !== '_template.md')) {
    expect(index).toContain(`(${page})`)
  }
})
