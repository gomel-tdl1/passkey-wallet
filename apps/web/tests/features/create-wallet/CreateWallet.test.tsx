import { newPasskey } from '@passkey-wallet/shared/testing'
import { cleanup, render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, type Mock, vi } from 'vitest'
import { App } from '@/app/App.tsx'
import { createPasskey, isPasskeySupported } from '@/shared/lib/passkey/index.ts'
import { stubFetch } from '../../helpers/fetch.ts'
import { jsonResponse } from '../../helpers/responses.ts'

vi.mock('@/shared/lib/passkey/index.ts', async (importOriginal) => {
  const { withMockedPasskeys } = await import('../../helpers/passkeyModule.ts')
  return withMockedPasskeys(await importOriginal<typeof import('@/shared/lib/passkey/index.ts')>())
})

// A saved wallet opens the wallet page, which reads its balance from the chain. These tests count
// the API's fetch calls, so the chain reads are mocked and never reach that fetch.
vi.mock('@/entities/wallet/api/chainReads.ts', async (importOriginal) => {
  const { withMockedChainReads } = await import('../../helpers/chainModule.ts')
  return withMockedChainReads(
    await importOriginal<typeof import('@/entities/wallet/api/chainReads.ts')>(),
  )
})

const ADDRESS = `0x${'ab'.repeat(20)}`
const WARNING = 'A lost passkey means a lost wallet. There is no recovery.'
// Waiting longer than the page's retry delays, so a retried save has time to succeed.
const RETRY_WAIT_MS = 5_000

const key = newPasskey()
const PASSKEY = { passkeyId: 'passkey-1', publicKeyX: key.x, publicKeyY: key.y }
const SAVED_WALLET = { ...PASSKEY, address: ADDRESS }
const SAVE_BODY = JSON.stringify({
  passkeyId: PASSKEY.passkeyId,
  publicKeyX: PASSKEY.publicKeyX,
  publicKeyY: PASSKEY.publicKeyY,
})

let fetchMock: Mock<typeof fetch>

beforeEach(() => {
  vi.mocked(isPasskeySupported).mockReturnValue(true)
  vi.mocked(createPasskey).mockResolvedValue(PASSKEY)
  fetchMock = stubFetch()
})

afterEach(() => {
  cleanup()
  vi.mocked(createPasskey).mockReset()
  vi.unstubAllGlobals()
})

// Opens the create screen, past the warning, and confirms it.
async function confirmCreate(user: ReturnType<typeof userEvent.setup>) {
  render(<App />)
  await user.click(screen.getByRole('button', { name: 'Create a wallet' }))
  await user.click(screen.getByRole('button', { name: 'I understand, create my passkey' }))
}

it('shows the warning first and calls the passkey prompt only after the visitor confirms', async () => {
  fetchMock.mockResolvedValueOnce(jsonResponse(201, SAVED_WALLET))
  const user = userEvent.setup()
  render(<App />)

  await user.click(screen.getByRole('button', { name: 'Create a wallet' }))
  expect(screen.getByText(WARNING)).toBeTruthy()
  expect(createPasskey).not.toHaveBeenCalled()

  await user.click(screen.getByRole('button', { name: 'I understand, create my passkey' }))
  await screen.findByText(ADDRESS)
  expect(createPasskey).toHaveBeenCalledTimes(1)
})

it('shows the address only after the server saved the wallet, retrying 503 responses', async () => {
  fetchMock
    .mockResolvedValueOnce(jsonResponse(503, {}))
    .mockResolvedValueOnce(jsonResponse(503, {}))
    .mockResolvedValueOnce(jsonResponse(201, SAVED_WALLET))
  const user = userEvent.setup()

  await confirmCreate(user)
  expect(screen.queryByText(ADDRESS)).toBeNull()

  await screen.findByText(ADDRESS, {}, { timeout: RETRY_WAIT_MS })
  expect(fetchMock).toHaveBeenCalledTimes(3)
})

it('offers Try again when the server keeps failing, and then resends the same passkey', async () => {
  fetchMock.mockResolvedValue(jsonResponse(503, {}))
  const user = userEvent.setup()
  await confirmCreate(user)

  await screen.findByRole('button', { name: 'Try again' }, { timeout: RETRY_WAIT_MS })
  expect(screen.queryByText(ADDRESS)).toBeNull()

  fetchMock.mockResolvedValue(jsonResponse(201, SAVED_WALLET))
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  await screen.findByText(ADDRESS, {}, { timeout: RETRY_WAIT_MS })

  expect(createPasskey).toHaveBeenCalledTimes(1)
  const bodies = fetchMock.mock.calls.map(([, init]) => String(init?.body))
  expect(new Set(bodies)).toEqual(new Set([SAVE_BODY]))
})

it('shows an error and no address when the passkey ID is saved with another key', async () => {
  fetchMock.mockResolvedValue(
    jsonResponse(409, { message: 'This passkey ID is already saved with another key' }),
  )
  const user = userEvent.setup()

  await confirmCreate(user)

  await screen.findByText(/already saved with a different key/)
  expect(screen.queryByText(ADDRESS)).toBeNull()
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

it('goes back to the start when the visitor cancels the passkey prompt', async () => {
  vi.mocked(createPasskey).mockRejectedValue(
    new DOMException('The operation either timed out or was not allowed.', 'NotAllowedError'),
  )
  const user = userEvent.setup()
  render(<App />)

  await user.click(screen.getByRole('button', { name: 'Create a wallet' }))
  await user.click(screen.getByRole('button', { name: 'I understand, create my passkey' }))

  await screen.findByRole('button', { name: 'Create a wallet' })
  expect(screen.queryByText(WARNING)).toBeNull()
  expect(fetchMock).not.toHaveBeenCalled()
})

it('keeps the warning and says so when the passkey cannot be created', async () => {
  vi.mocked(createPasskey).mockRejectedValue(new Error('The authenticator is missing'))
  const user = userEvent.setup()
  render(<App />)

  await user.click(screen.getByRole('button', { name: 'Create a wallet' }))
  await user.click(screen.getByRole('button', { name: 'I understand, create my passkey' }))

  await screen.findByText('The passkey could not be created. Try again.')
  expect(screen.getByText(WARNING)).toBeTruthy()
  expect(fetchMock).not.toHaveBeenCalled()
})

it('goes back to the start from the conflict message, which offers no retry', async () => {
  fetchMock.mockResolvedValue(
    jsonResponse(409, { message: 'This passkey ID is already saved with another key' }),
  )
  const user = userEvent.setup()
  await confirmCreate(user)

  await screen.findByText(/already saved with a different key/)
  await user.click(screen.getByRole('button', { name: 'Back' }))

  await screen.findByRole('button', { name: 'Create a wallet' })
  expect(screen.queryByText(/already saved with a different key/)).toBeNull()
})
