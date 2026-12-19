import {
  buildOperation,
  encodeInitData,
  encodeWebAuthnSignature,
  FACTORY_ADDRESS,
  getOperationHash,
  type WalletRecord,
} from '@passkey-wallet/shared'
import {
  newPasskey,
  signChallenge as signWithKey,
  type TestPasskey,
} from '@passkey-wallet/shared/testing'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { parseEther } from 'viem'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { QueryProvider } from '@/app/providers/QueryProvider.tsx'
import { readBalance, readIsDeployed, readNonce } from '@/entities/wallet/index.ts'
import { WalletPage } from '@/pages/wallet/index.ts'
import { isPasskeySupported, signOperation } from '@/shared/lib/passkey/index.ts'
import {
  ESTIMATED_GAS,
  FAST_FEES,
  type FakeApiOptions,
  type FakeTransferApi,
  installFakeTransferApi,
  operationFromRpc,
} from '../../helpers/fakeTransferApi.ts'

vi.mock('@/shared/lib/passkey/index.ts', async (importOriginal) => {
  const { withMockedPasskeys } = await import('../../helpers/passkeyModule.ts')
  return withMockedPasskeys(await importOriginal<typeof import('@/shared/lib/passkey/index.ts')>())
})

vi.mock('@/entities/wallet/api/chainReads.ts', async (importOriginal) => {
  const { withMockedChainReads } = await import('../../helpers/chainModule.ts')
  return withMockedChainReads(
    await importOriginal<typeof import('@/entities/wallet/api/chainReads.ts')>(),
  )
})

const PASSKEY_ID = 'passkey-1'
const ADDRESS = `0x${'cd'.repeat(20)}` as const
const RECIPIENT = `0x${'11'.repeat(20)}` as const
const TX_HASH = `0x${'ab'.repeat(32)}` as const
const ETHERSCAN_TX_URL = `https://sepolia.etherscan.io/tx/${TX_HASH}`
const ETHERSCAN_ADDRESS_URL = `https://sepolia.etherscan.io/address/${ADDRESS}`
// The fee of the fake bundler's estimate at its fast tier: (120k + 600k + 60k) gas at 3 gwei.
const MAX_FEE_ETH = '0.00234'
const SUCCEEDED_MESSAGE = 'Transfer sent.'
const FAILED_MESSAGE = 'Transfer failed. Only the network fee was spent.'
const WAITING_MESSAGE = 'Waiting for a block'
const NOTHING_SENT = 'Nothing was sent.'

let passkey: TestPasskey
let wallet: WalletRecord
let api: FakeTransferApi

function walletOf(deployedPasskey: TestPasskey): WalletRecord {
  return {
    passkeyId: PASSKEY_ID,
    publicKeyX: deployedPasskey.x,
    publicKeyY: deployedPasskey.y,
    address: ADDRESS,
  }
}

// The passkey signs the operation's hash with the test's key, as Face ID would.
function signsWithTestKey() {
  vi.mocked(signOperation).mockImplementation(async (operation) => {
    return encodeWebAuthnSignature(signWithKey(passkey.privateKey, getOperationHash(operation)))
  })
}

function givenChain({ balance, deployed = true }: { balance: string; deployed?: boolean }) {
  vi.mocked(readBalance).mockResolvedValue(parseEther(balance))
  vi.mocked(readNonce).mockResolvedValue(0n)
  vi.mocked(readIsDeployed).mockResolvedValue(deployed)
}

function renderWallet() {
  return render(
    <QueryProvider>
      <WalletPage wallet={wallet} />
    </QueryProvider>,
  )
}

function isDisabled(name: string): boolean {
  return (screen.getByRole('button', { name }) as HTMLButtonElement).disabled
}

// Fills in the form and waits until the fee is known and Send can be pressed.
async function fillFormAndWaitForFee(user: ReturnType<typeof userEvent.setup>, amount = '0.01') {
  await user.type(screen.getByLabelText('Recipient'), RECIPIENT)
  await user.type(screen.getByLabelText('Amount (ETH)'), amount)
  await screen.findByText(new RegExp(`up to ${MAX_FEE_ETH} ETH`))
  await waitFor(() => expect(isDisabled('Send')).toBe(false))
}

async function sendOnce(user: ReturnType<typeof userEvent.setup>, amount?: string) {
  await fillFormAndWaitForFee(user, amount)
  await user.click(screen.getByRole('button', { name: 'Send' }))
}

beforeEach(() => {
  vi.mocked(isPasskeySupported).mockReturnValue(true)
  passkey = newPasskey()
  wallet = walletOf(passkey)
  givenChain({ balance: '1' })
  signsWithTestKey()
})

afterEach(() => {
  cleanup()
  vi.mocked(signOperation).mockReset()
  vi.mocked(readBalance).mockReset()
  vi.mocked(readNonce).mockReset()
  vi.mocked(readIsDeployed).mockReset()
  vi.unstubAllGlobals()
})

function givenApi(options: FakeApiOptions = {}) {
  api = installFakeTransferApi(options)
  return api
}

it('keeps Send disabled while the balance is empty', async () => {
  givenChain({ balance: '0' })
  givenApi()
  renderWallet()

  await screen.findByText('0 ETH')
  expect(isDisabled('Send')).toBe(true)
})

it('shows the fee as the most it can cost, paid by you', async () => {
  givenApi()
  const user = userEvent.setup()
  renderWallet()

  await fillFormAndWaitForFee(user)

  expect(screen.getByText(new RegExp(`up to ${MAX_FEE_ETH} ETH, paid by you`))).toBeTruthy()
})

it('explains that there is not enough ETH, with the numbers, and does not open the passkey prompt', async () => {
  givenChain({ balance: '0.005' })
  givenApi()
  const user = userEvent.setup()
  renderWallet()

  await sendOnce(user)

  await screen.findByText(/Not enough ETH/)
  expect(screen.getByRole('alert').textContent).toContain('0.01234 ETH')
  expect(signOperation).not.toHaveBeenCalled()
  expect(api.posts).toHaveLength(0)
})

it('does not open the passkey prompt for a recipient that is not an address', async () => {
  givenApi()
  const user = userEvent.setup()
  renderWallet()
  await user.type(screen.getByLabelText('Recipient'), '0x1234')
  await user.type(screen.getByLabelText('Amount (ETH)'), '0.01')

  await user.click(screen.getByRole('button', { name: 'Send' }))

  await screen.findByText('Enter a valid Ethereum address.')
  expect(signOperation).not.toHaveBeenCalled()
})

it('sends a transfer and shows the Etherscan link once the status is succeeded', async () => {
  givenApi({
    statusOf: (hash) => ({
      hash,
      status: 'succeeded',
      transactionHash: TX_HASH,
      etherscanUrl: ETHERSCAN_TX_URL,
    }),
  })
  const user = userEvent.setup()
  renderWallet()

  await sendOnce(user)

  await screen.findByText(SUCCEEDED_MESSAGE)
  expect(screen.getByRole('link', { name: 'View on Etherscan' }).getAttribute('href')).toBe(
    ETHERSCAN_TX_URL,
  )
  expect(signOperation).toHaveBeenCalledTimes(1)
})

it('says it is waiting for a block while pending, with an Etherscan link to the wallet', async () => {
  givenApi()
  const user = userEvent.setup()
  renderWallet()

  await sendOnce(user)

  await screen.findByText(WAITING_MESSAGE)
  expect(screen.queryByText(SUCCEEDED_MESSAGE)).toBeNull()
  expect(screen.getByRole('link', { name: 'View wallet on Etherscan' }).getAttribute('href')).toBe(
    ETHERSCAN_ADDRESS_URL,
  )
})

it('does not start a second transfer while one is waiting for a block', async () => {
  givenApi()
  const user = userEvent.setup()
  renderWallet()
  await sendOnce(user)
  await screen.findByText(WAITING_MESSAGE)

  expect(isDisabled('Send')).toBe(true)
})

it('says the transfer failed and that only the network fee was spent', async () => {
  givenApi({
    statusOf: (hash) => ({ hash, status: 'failed', failureReason: 'reverted' }),
  })
  const user = userEvent.setup()
  renderWallet()

  await sendOnce(user)

  await screen.findByText(FAILED_MESSAGE)
  expect(screen.queryByText(SUCCEEDED_MESSAGE)).toBeNull()
})

it.each([
  [422, 'The bundler refused the transfer.'],
  [400, 'The transfer or its signature was refused.'],
  [404, 'This wallet is not known to the server.'],
  [409, 'The wallet has a transfer in progress or its nonce changed.'],
])(
  'shows the answer of the server for status %i, and that nothing was sent',
  async (status, text) => {
    givenApi({ postAnswers: [{ status }] })
    const user = userEvent.setup()
    renderWallet()

    await sendOnce(user)

    await screen.findByText(new RegExp(text.replace('.', '\\.')))
    expect(screen.getByText(new RegExp(NOTHING_SENT))).toBeTruthy()
  },
)

it('does not sign again after a network error on POST, and follows the transfer by its hash', async () => {
  givenApi({ postAnswers: [new TypeError('Failed to fetch')] })
  const user = userEvent.setup()
  renderWallet()

  await sendOnce(user)

  await screen.findByText(/could not tell whether the transfer was sent/)
  expect(signOperation).toHaveBeenCalledTimes(1)
  expect(api.fetch.mock.calls.map(([url]) => String(url))).toContainEqual(
    expect.stringMatching(/^\/api\/transfers\/0x[0-9a-f]{64}$/),
  )
})

it('sends the same signed operation again when the visitor asks, without a new passkey prompt', async () => {
  givenApi({ postAnswers: [{ status: 503 }] })
  const user = userEvent.setup()
  renderWallet()
  await sendOnce(user)
  await screen.findByText(/could not tell whether the transfer was sent/)

  await user.click(screen.getByRole('button', { name: 'Send again' }))

  await waitFor(() => expect(api.posts).toHaveLength(2))
  expect(api.posts[1]).toEqual(api.posts[0])
  expect(signOperation).toHaveBeenCalledTimes(1)
})

it('does not open the passkey prompt when the visitor cancels it, and returns to the form with no error', async () => {
  vi.mocked(signOperation).mockRejectedValue(
    new DOMException('The operation either timed out or was not allowed.', 'NotAllowedError'),
  )
  givenApi()
  const user = userEvent.setup()
  renderWallet()

  await sendOnce(user)

  await waitFor(() => expect(isDisabled('Send')).toBe(false))
  expect(api.posts).toHaveLength(0)
  expect(screen.queryByRole('alert')).toBeNull()
})

it('sends the first transfer with the factory data that deploys the wallet', async () => {
  givenChain({ balance: '1', deployed: false })
  givenApi()
  const user = userEvent.setup()
  renderWallet()

  await sendOnce(user)
  await screen.findByText(WAITING_MESSAGE)

  expect(api.posts[0]?.factory).toBe(FACTORY_ADDRESS.toLowerCase())
})

it('leaves the factory data out of a later transfer', async () => {
  givenApi()
  const user = userEvent.setup()
  renderWallet()

  await sendOnce(user)
  await screen.findByText(WAITING_MESSAGE)

  expect(api.posts[0]?.factory).toBeUndefined()
})

it('posts exactly the operation that buildOperation builds from the same values', async () => {
  givenChain({ balance: '1', deployed: false })
  givenApi({ postAnswers: [{ status: 202 }] })
  const user = userEvent.setup()
  renderWallet()

  await sendOnce(user)
  await screen.findByText(WAITING_MESSAGE)

  const expected = buildOperation({
    sender: ADDRESS,
    nonce: 0n,
    to: RECIPIENT,
    value: parseEther('0.01'),
    gas: ESTIMATED_GAS,
    fees: FAST_FEES,
    deploy: { initData: encodeInitData(passkey.x, passkey.y) },
  })
  const [first] = api.posts
  if (!first) throw new Error('The transfer was not posted')
  const posted = operationFromRpc(first)
  // The API lower-cases addresses before it compares them, so the factory is compared the same way.
  const expectedFactory = expected.factory?.toLowerCase()
  expect({ ...posted, factory: posted.factory, signature: '0x' }).toEqual({
    ...expected,
    factory: expectedFactory,
    signature: '0x',
  })
})
