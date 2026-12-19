import { readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

// The Feature-Sliced layers, from the top down. Anything else at the top of the web source would
// sit outside the layer rules that Steiger checks.
const LAYERS = ['app', 'pages', 'features', 'entities', 'shared']

const webSource = resolve(import.meta.dirname, '../../apps/web/src')

test('apps/web/src holds only the Feature-Sliced layers at the top', () => {
  expect(readdirSync(webSource).sort()).toEqual([...LAYERS].sort())
})
