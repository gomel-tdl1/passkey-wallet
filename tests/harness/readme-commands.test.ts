import { expect, test } from 'vitest'
import { documentsSetting, parsePnpmCommands } from '../helpers/readme-commands.ts'

test('a setting is not documented by a longer name that contains it', () => {
  const readme = 'Set `VITE_SEPOLIA_RPC_URL` in apps/web/.env.'

  expect(documentsSetting(readme, 'SEPOLIA_RPC_URL')).toBe(false)
  expect(documentsSetting(readme, 'VITE_SEPOLIA_RPC_URL')).toBe(true)
})

test('only pnpm commands in code spans or code blocks count', () => {
  const readme = [
    'pnpm is the package manager. Run `pnpm check` to test.',
    '```sh',
    'pnpm --filter @passkey-wallet/api build',
    '```',
  ].join('\n')

  expect(parsePnpmCommands(readme)).toEqual([
    { script: 'check' },
    { filter: '@passkey-wallet/api', script: 'build' },
  ])
})
