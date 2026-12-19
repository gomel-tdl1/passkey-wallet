import {
  buildOperation,
  encodeInitData,
  encodeWebAuthnSignature,
  etherscanTransactionUrl,
  FACTORY_ADDRESS,
  getOperationHash,
  VERIFICATION_GAS_PADDING,
  verifyOperationSignature,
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
import { readBalance } from '@/entities/wallet/api/chainReads.ts'
import { readIsDeployed, readNonce } from '@/entities/wallet/index.ts'
import {
  QUOTE_MAX_AGE_MS,
  QUOTE_REFRESH_MS,
} from '@/features/send-transfer/model/useTransferQuote.ts'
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
const ETHERSCAN_ADDRESS_URL = `https://sepolia.etherscan.io/address/${ADDRESS}`
// The fee of the fake estimate at the fast tier: (120k + 620k + 60k) gas at 3 gwei. The 620k includes
// the padding for the placeholder signature.
const MAX_FEE_ETH = '0.0024'
const SUCCEEDED_MESSAGE = 'Transfer sent.'
const FAILED_MESSAGE = 'Transfer failed. Only the network fee was spent.'
const NOT_SENT_MESSAGE = 'Not sent. No ETH was spent.'
const WAITING_MESSAGE = 'Waiting for a block'
const NOTHING_SENT = 'Nothing was sent.'
const QUOTE_FAILED = /could not work out the fee/
const FEE_UPDATING = /being updated/
const PRICE_METHOD = 'pimlico_getUserOperationGasPrice'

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

function givenApi(options: FakeApiOptions = {}) {
  api = installFakeTransferApi(options)
  return api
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

type User = ReturnType<typeof userEvent.setup>

// Fills in the form and waits until the fee is known and Send can be pressed.
async function fillFormAndWaitForFee(user: User, amount = '0.01') {
  await user.type(screen.getByLabelText('Recipient'), RECIPIENT)
  await user.type(screen.getByLabelText('Amount (ETH)'), amount)
  await screen.findByText(new RegExp(`Network fee: up to ${MAX_FEE_ETH} ETH`))
  await waitFor(() => expect(isDisabled('Send')).toBe(false))
}

async function sendOnce(user: User, amount?: string) {
  await fillFormAndWaitForFee(user, amount)
  await user.click(screen.getByRole('button', { name: 'Send' }))
}

function bundlerCallsOf(method: string): number {
  return api.bundlerMethods.filter((name) => name === method).length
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
  vi.useRealTimers()
  vi.mocked(signOperation).mockReset()
  vi.mocked(readBalance).mockReset()
  vi.mocked(readNonce).mockReset()
  vi.mocked(readIsDeployed).mockReset()
  vi.unstubAllGlobals()
})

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
  expect(screen.getByRole('alert').textContent).toContain('0.0124 ETH')
  expect(signOperation).not.toHaveBeenCalled()
  expect(api.posts).toHaveLength(0)
})

it('explains not enough ETH from the amount alone when the fee cannot be worked out', async () => {
  givenChain({ balance: '0.005' })
  givenApi({ estimateFails: true })
  const user = userEvent.setup()
  renderWallet()

  await user.type(screen.getByLabelText('Recipient'), RECIPIENT)
  await user.type(screen.getByLabelText('Amount (ETH)'), '0.01')

  const alert = await screen.findByText(/Not enough ETH/)
  expect(alert.textContent).toContain('0.01 ETH')
  expect(alert.textContent).toContain('0.005 ETH')
  expect(signOperation).not.toHaveBeenCalled()
})

it('shows a plain message when the fee cannot be worked out, and Try again works once the bundler answers', async () => {
  const options: FakeApiOptions = { estimateFails: true }
  givenApi(options)
  const user = userEvent.setup()
  renderWallet()
  await user.type(screen.getByLabelText('Recipient'), RECIPIENT)
  await user.type(screen.getByLabelText('Amount (ETH)'), '0.01')

  await screen.findByText(QUOTE_FAILED)
  options.estimateFails = false
  await user.click(screen.getByRole('button', { name: 'Try again' }))

  await screen.findByText(new RegExp(`Network fee: up to ${MAX_FEE_ETH} ETH`))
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
    statusOf: (hash) => ({ hash, status: 'succeeded', transactionHash: TX_HASH }),
  })
  const user = userEvent.setup()
  renderWallet()

  await sendOnce(user)

  await screen.findByText(SUCCEEDED_MESSAGE)
  expect(screen.getByRole('link', { name: 'View on Etherscan' }).getAttribute('href')).toBe(
    etherscanTransactionUrl(TX_HASH),
  )
  expect(signOperation).toHaveBeenCalledTimes(1)
})

it('builds the Etherscan link from the transaction hash, not from a URL the server sent', async () => {
  givenApi({
    statusOf: (hash) => ({
      hash,
      status: 'succeeded',
      transactionHash: TX_HASH,
      etherscanUrl: 'https://example.invalid/not-etherscan',
    }),
  })
  const user = userEvent.setup()
  renderWallet()

  await sendOnce(user)

  await screen.findByText(SUCCEEDED_MESSAGE)
  expect(screen.getByRole('link', { name: 'View on Etherscan' }).getAttribute('href')).toBe(
    etherscanTransactionUrl(TX_HASH),
  )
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
    statusOf: (hash) => ({
      hash,
      status: 'failed',
      transactionHash: TX_HASH,
      failureReason: 'reverted',
    }),
  })
  const user = userEvent.setup()
  renderWallet()

  await sendOnce(user)

  await screen.findByText(FAILED_MESSAGE)
  expect(screen.queryByText(SUCCEEDED_MESSAGE)).toBeNull()
})

it('says nothing was sent when a failed transfer has no transaction', async () => {
  givenApi({ statusOf: (hash) => ({ hash, status: 'failed', failureReason: 'refused' }) })
  const user = userEvent.setup()
  renderWallet()

  await sendOnce(user)

  await screen.findByText(NOT_SENT_MESSAGE)
  expect(screen.queryByText(FAILED_MESSAGE)).toBeNull()
})

it('says nothing was sent when the server answers 200 with a failed transfer that has no transaction', async () => {
  givenApi({ postAnswers: [{ status: 200, view: 'failed' }] })
  const user = userEvent.setup()
  renderWallet()

  await sendOnce(user)

  await screen.findByText(NOT_SENT_MESSAGE)
  expect(screen.queryByText(FAILED_MESSAGE)).toBeNull()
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

it('uses a fresh fee and nonce for the next Send after a refusal', async () => {
  vi.mocked(readNonce).mockResolvedValueOnce(0n).mockResolvedValue(1n)
  givenApi({ postAnswers: [{ status: 422 }] })
  const user = userEvent.setup()
  renderWallet()
  await sendOnce(user)
  await screen.findByText(/Nothing was sent/)

  await waitFor(async () => {
    await user.click(screen.getByRole('button', { name: 'Send' }))
    expect(api.posts).toHaveLength(2)
  })

  expect(api.posts[1]?.nonce).toBe('0x1')
  expect(bundlerCallsOf(PRICE_METHOD)).toBe(2)
  expect(signOperation).toHaveBeenCalledTimes(2)
})

it('does not sign again after a network error on POST, and follows the transfer by its hash', async () => {
  givenApi({ postAnswers: [new TypeError('Failed to fetch')] })
  const user = userEvent.setup()
  renderWallet()

  await sendOnce(user)

  await screen.findByText(/could not tell whether the transfer was sent/)
  expect(signOperation).toHaveBeenCalledTimes(1)
  const [posted] = api.posts
  if (!posted) throw new Error('The transfer was not posted')
  const hash = getOperationHash(operationFromRpc(posted))
  expect(api.fetch.mock.calls.map(([url]) => String(url))).toContain(`/api/transfers/${hash}`)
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

it('returns to the form with no error and posts nothing when the visitor cancels the passkey prompt', async () => {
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

it('posts an operation that the wallet accepts, and that equals buildOperation with the same values', async () => {
  givenChain({ balance: '1', deployed: false })
  givenApi({ postAnswers: [{ status: 202 }] })
  const user = userEvent.setup()
  renderWallet()

  await sendOnce(user)
  await screen.findByText(WAITING_MESSAGE)

  const [first] = api.posts
  if (!first) throw new Error('The transfer was not posted')
  const posted = operationFromRpc(first)
  expect(verifyOperationSignature(posted, { x: passkey.x, y: passkey.y })).toBe(true)
  const expected = buildOperation({
    sender: ADDRESS,
    nonce: 0n,
    to: RECIPIENT,
    value: parseEther('0.01'),
    gas: {
      ...ESTIMATED_GAS,
      verificationGasLimit: ESTIMATED_GAS.verificationGasLimit + VERIFICATION_GAS_PADDING,
    },
    fees: FAST_FEES,
    deploy: { initData: encodeInitData(passkey.x, passkey.y) },
  })
  // The API lower-cases addresses before it compares them, so the factory is compared the same way.
  expect({ ...posted, factory: posted.factory, signature: '0x' }).toEqual({
    ...expected,
    factory: expected.factory?.toLowerCase(),
    signature: '0x',
  })
})

it('sends the nonce the chain reports, not a fixed one', async () => {
  vi.mocked(readNonce).mockResolvedValue(5n)
  givenApi()
  const user = userEvent.setup()
  renderWallet()

  await sendOnce(user)
  await screen.findByText(WAITING_MESSAGE)

  expect(api.posts[0]?.nonce).toBe('0x5')
})

it('asks the bundler for a fresh fee on the refresh interval', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  givenApi()
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  renderWallet()
  await fillFormAndWaitForFee(user)
  const before = bundlerCallsOf(PRICE_METHOD)

  await vi.advanceTimersByTimeAsync(QUOTE_REFRESH_MS)

  expect(bundlerCallsOf(PRICE_METHOD)).toBe(before + 1)
})

it('shows the failure and Try again once the fee cannot be refreshed past its maximum age, and Try again works once the bundler answers', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const options: FakeApiOptions = {}
  givenApi(options)
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  renderWallet()
  await fillFormAndWaitForFee(user)
  options.estimateFails = true
  await vi.advanceTimersByTimeAsync(QUOTE_MAX_AGE_MS + QUOTE_REFRESH_MS)

  await user.click(screen.getByRole('button', { name: 'Send' }))

  await screen.findByText(QUOTE_FAILED)
  expect(signOperation).not.toHaveBeenCalled()

  options.estimateFails = false
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(screen.queryByText(QUOTE_FAILED)).toBeNull())
  await user.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(signOperation).toHaveBeenCalledTimes(1))
})

it('refuses to sign with a fee that is older than the maximum age, and says so', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  givenApi({ bundlerAnswersBeforeHang: 2 })
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  renderWallet()
  await fillFormAndWaitForFee(user)
  await vi.advanceTimersByTimeAsync(QUOTE_MAX_AGE_MS + 1_000)

  await user.click(screen.getByRole('button', { name: 'Send' }))

  await screen.findByText(FEE_UPDATING)
  expect(signOperation).not.toHaveBeenCalled()
})
