import { readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

// The Feature-Sliced layers, from the top down. Anything else at the top of the web source would
// sit outside the layer rules that Steiger checks.
const LAYERS = ['app', 'pages', 'features', 'entities', 'shared']

const webSource = resolve(import.meta.dirname, '../../apps/web/src')

test('apps/web/src holds only the Feature-Sliced layers at the top', () => {
  // Finder writes a hidden .DS_Store into any folder it opens. It is not part of the layout.
  const visible = readdirSync(webSource).filter((name) => !name.startsWith('.'))
  expect(visible.sort()).toEqual([...LAYERS].sort())
})
