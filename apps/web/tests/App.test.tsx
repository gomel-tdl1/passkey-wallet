import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../src/App.tsx'
import { isPasskeySupported } from '../src/passkey/index.ts'

vi.mock('../src/passkey/index.ts', async (importOriginal) => {
  const { withMockedPasskeys } = await import('./helpers/passkeyModule.ts')
  return withMockedPasskeys(await importOriginal<typeof import('../src/passkey/index.ts')>())
})

beforeEach(() => {
  vi.mocked(isPasskeySupported).mockReturnValue(true)
})

afterEach(cleanup)

it('says the browser has no passkeys and offers no way to create or open a wallet', () => {
  vi.mocked(isPasskeySupported).mockReturnValue(false)

  render(<App />)

  expect(screen.getByText(/does not support passkeys/)).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Create a wallet' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Open my wallet' })).toBeNull()
})
