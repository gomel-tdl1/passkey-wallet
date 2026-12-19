import { newPasskey, signChallenge as signWithKey } from '@passkey-wallet/shared/testing'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import type { Hex } from 'viem'
import { afterEach, beforeEach, expect, it, type Mock, vi } from 'vitest'
import { App } from '@/app/App.tsx'
import { isPasskeySupported, signChallenge } from '@/shared/lib/passkey/index.ts'
import { stubFetch } from '../../helpers/fetch.ts'
import { jsonResponse } from '../../helpers/responses.ts'

vi.mock('@/shared/lib/passkey/index.ts', async (importOriginal) => {
  const { withMockedPasskeys } = await import('../../helpers/passkeyModule.ts')
  return withMockedPasskeys(await importOriginal<typeof import('@/shared/lib/passkey/index.ts')>())
})

// The wallet page reads its balance from the chain once the wallet is opened. The chain reads are
// mocked, so no request reaches the fetch stub that these tests count.
vi.mock('@/entities/wallet/api/chainReads.ts', async (importOriginal) => {
  const { withMockedChainReads } = await import('../../helpers/chainModule.ts')
  return withMockedChainReads(
    await importOriginal<typeof import('@/entities/wallet/api/chainReads.ts')>(),
  )
})

const ADDRESS = `0x${'cd'.repeat(20)}`
const PASSKEY_ID = 'passkey-1'
const CHECK_FAILED_MESSAGE = 'We could not check this passkey. Try again.'
const CHALLENGE_PATTERN = /^0x[0-9a-f]{64}$/

// The browser signs with the passkey the test holds, and reports the passkey ID it used.
function signedBy(privateKey: Hex, id = PASSKEY_ID) {
  return async (challenge: Hex) => ({ passkeyId: id, result: signWithKey(privateKey, challenge) })
}

// The API's answer for the stored passkey, with the public key a passkey gave when it was created.
function storedWallet(publicKey: { x: Hex; y: Hex }) {
  return {
    passkeyId: PASSKEY_ID,
    publicKeyX: publicKey.x,
    publicKeyY: publicKey.y,
    address: ADDRESS,
  }
}

let fetchMock: Mock<typeof fetch>

beforeEach(() => {
  vi.mocked(isPasskeySupported).mockReturnValue(true)
  fetchMock = stubFetch()
})

afterEach(() => {
  cleanup()
  vi.mocked(signChallenge).mockReset()
  vi.unstubAllGlobals()
})

it('reports a passkey that has no wallet here', async () => {
  const stored = newPasskey()
  vi.mocked(signChallenge).mockImplementation(signedBy(stored.privateKey))
  fetchMock.mockResolvedValueOnce(jsonResponse(404, { message: 'No wallet has this passkey ID' }))
  const user = userEvent.setup()
  render(<App />)

  await user.click(screen.getByRole('button', { name: 'Open my wallet' }))

  await screen.findByText('This passkey has no wallet here')
  expect(screen.queryByText(ADDRESS)).toBeNull()
})

it('opens the wallet with the stored address when the signature matches the stored key', async () => {
  const stored = newPasskey()
  vi.mocked(signChallenge).mockImplementation(signedBy(stored.privateKey))
  fetchMock.mockResolvedValueOnce(jsonResponse(200, storedWallet(stored)))
  const user = userEvent.setup()
  render(<App />)

  await user.click(screen.getByRole('button', { name: 'Open my wallet' }))

  await screen.findByText(ADDRESS)
  expect(fetchMock.mock.calls[0]?.[0]).toBe(`/api/wallets/${PASSKEY_ID}`)
})

it('asks the passkey for a signature of a random 32-byte challenge, without choosing a passkey', async () => {
  const stored = newPasskey()
  vi.mocked(signChallenge).mockImplementation(signedBy(stored.privateKey))
  fetchMock.mockResolvedValueOnce(jsonResponse(200, storedWallet(stored)))
  const user = userEvent.setup()
  render(<App />)

  await user.click(screen.getByRole('button', { name: 'Open my wallet' }))
  await screen.findByText(ADDRESS)

  const [challenge, credentialId] = vi.mocked(signChallenge).mock.calls[0] ?? []
  expect(challenge).toMatch(CHALLENGE_PATTERN)
  expect(credentialId).toBeUndefined()
})

it('does not open the wallet when the signature is made by another key', async () => {
  const stored = newPasskey()
  const other = newPasskey()
  vi.mocked(signChallenge).mockImplementation(signedBy(other.privateKey))
  fetchMock.mockResolvedValueOnce(jsonResponse(200, storedWallet(stored)))
  const user = userEvent.setup()
  render(<App />)

  await user.click(screen.getByRole('button', { name: 'Open my wallet' }))

  await screen.findByText(/was not opened/)
  expect(screen.queryByText(ADDRESS)).toBeNull()
})

it('goes back to the start, without an error, when the visitor cancels the passkey prompt', async () => {
  vi.mocked(signChallenge).mockRejectedValue(
    new DOMException('The operation either timed out or was not allowed.', 'NotAllowedError'),
  )
  fetchMock.mockResolvedValue(jsonResponse(200, {}))
  const user = userEvent.setup()
  render(<App />)

  await user.click(screen.getByRole('button', { name: 'Open my wallet' }))

  await screen.findByRole('button', { name: 'Open my wallet' })
  expect(screen.getByRole('button', { name: 'Create a wallet' })).toBeTruthy()
  expect(screen.queryByText(/was not opened/)).toBeNull()
  expect(screen.queryByText('This passkey has no wallet here')).toBeNull()
  expect(fetchMock).not.toHaveBeenCalled()
})

it('asks for a new random challenge each time the visitor opens the wallet', async () => {
  const stored = newPasskey()
  const other = newPasskey()
  vi.mocked(signChallenge).mockImplementation(signedBy(other.privateKey))
  fetchMock.mockResolvedValue(jsonResponse(200, storedWallet(stored)))
  const user = userEvent.setup()
  render(<App />)

  await user.click(screen.getByRole('button', { name: 'Open my wallet' }))
  await screen.findByText(/was not opened/)
  await user.click(screen.getByRole('button', { name: 'Open my wallet' }))
  await waitFor(() => expect(signChallenge).toHaveBeenCalledTimes(2))

  const [first, second] = vi.mocked(signChallenge).mock.calls.map(([challenge]) => challenge)
  expect(first).not.toEqual(second)
})

it('does not open the wallet when the valid signature is over a different challenge', async () => {
  const stored = newPasskey()
  const otherChallenge: Hex = `0x${'2a'.repeat(32)}`
  vi.mocked(signChallenge).mockResolvedValue({
    passkeyId: PASSKEY_ID,
    result: signWithKey(stored.privateKey, otherChallenge),
  })
  fetchMock.mockResolvedValueOnce(jsonResponse(200, storedWallet(stored)))
  const user = userEvent.setup()
  render(<App />)

  await user.click(screen.getByRole('button', { name: 'Open my wallet' }))

  await screen.findByText(/was not opened/)
  expect(screen.queryByText(ADDRESS)).toBeNull()
})

it('says it could not check the passkey when the server fails', async () => {
  const stored = newPasskey()
  vi.mocked(signChallenge).mockImplementation(signedBy(stored.privateKey))
  fetchMock.mockResolvedValueOnce(jsonResponse(500, {}))
  const user = userEvent.setup()
  render(<App />)

  await user.click(screen.getByRole('button', { name: 'Open my wallet' }))

  await screen.findByText(CHECK_FAILED_MESSAGE)
  expect(screen.queryByText(/was not opened/)).toBeNull()
})

it('says it could not check the passkey when the network is down', async () => {
  const stored = newPasskey()
  vi.mocked(signChallenge).mockImplementation(signedBy(stored.privateKey))
  fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  const user = userEvent.setup()
  render(<App />)

  await user.click(screen.getByRole('button', { name: 'Open my wallet' }))

  await screen.findByText(CHECK_FAILED_MESSAGE)
  expect(screen.queryByText(/was not opened/)).toBeNull()
})

it.each([
  ['another passkey ID', { passkeyId: 'other-passkey' }],
  ['a bad address', { address: '0x1234' }],
  ['a public key that is not 32 bytes', { publicKeyX: '0x1234' }],
])('does not open the wallet for a server answer with %s', async (_, fields) => {
  const stored = newPasskey()
  vi.mocked(signChallenge).mockImplementation(signedBy(stored.privateKey))
  fetchMock.mockResolvedValueOnce(jsonResponse(200, { ...storedWallet(stored), ...fields }))
  const user = userEvent.setup()
  render(<App />)

  await user.click(screen.getByRole('button', { name: 'Open my wallet' }))

  await screen.findByText(CHECK_FAILED_MESSAGE)
  expect(screen.queryByText(ADDRESS)).toBeNull()
})

// Whether a start-screen button is disabled. The buttons are native buttons, so the DOM says it.
function isDisabled(name: string): boolean {
  return (screen.getByRole('button', { name }) as HTMLButtonElement).disabled
}

it('shows no error after the visitor cancels the passkey prompt, once the button is enabled again', async () => {
  vi.mocked(signChallenge).mockRejectedValue(
    new DOMException('The operation either timed out or was not allowed.', 'NotAllowedError'),
  )
  const user = userEvent.setup()
  render(<App />)

  await user.click(screen.getByRole('button', { name: 'Open my wallet' }))

  await waitFor(() => expect(signChallenge).toHaveBeenCalled())
  await waitFor(() => expect(isDisabled('Open my wallet')).toBe(false))
  expect(screen.queryByText(CHECK_FAILED_MESSAGE)).toBeNull()
})

it('disables both start buttons and shows the wait while the passkey prompt is open', async () => {
  vi.mocked(signChallenge).mockReturnValue(new Promise<never>(() => {}))
  const user = userEvent.setup()
  render(<App />)

  await user.click(screen.getByRole('button', { name: 'Open my wallet' }))

  await screen.findByText('Waiting for your passkey…')
  expect(isDisabled('Create a wallet')).toBe(true)
  expect(isDisabled('Open my wallet')).toBe(true)
})

it('clears the old message when a new attempt starts', async () => {
  const stored = newPasskey()
  vi.mocked(signChallenge)
    .mockImplementationOnce(signedBy(stored.privateKey))
    .mockReturnValueOnce(new Promise<never>(() => {}))
  fetchMock.mockResolvedValueOnce(jsonResponse(404, { message: 'No wallet has this passkey ID' }))
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: 'Open my wallet' }))
  await screen.findByText('This passkey has no wallet here')

  await user.click(screen.getByRole('button', { name: 'Open my wallet' }))

  await screen.findByText('Waiting for your passkey…')
  expect(screen.queryByText('This passkey has no wallet here')).toBeNull()
})
