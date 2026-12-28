import {
  buildOperation,
  encodeInitData,
  etherscanTransactionUrl,
  FACTORY_ADDRESS,
  getOperationHash,
  VERIFICATION_GAS_PADDING,
  verifyOperationSignature,
  type WalletRecord,
} from '@passkey-wallet/shared'
import { newPasskey, type TestPasskey } from '@passkey-wallet/shared/testing'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { parseEther } from 'viem'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { QueryProvider } from '@/app/providers/QueryProvider.tsx'
import { readBalance } from '@/entities/wallet/api/chainReads.ts'
import { readIsDeployed, readNonce } from '@/entities/wallet/index.ts'
import { SendTransfer } from '@/features/send-transfer/index.ts'
import {
  QUOTE_MAX_AGE_MS,
  QUOTE_REFRESH_MS,
} from '@/features/send-transfer/model/useTransferQuote.ts'
import { isPasskeySupported, signOperation } from '@/shared/lib/passkey/index.ts'
import {
  ESTIMATED_GAS,
  FAST_FEES,
  type FakeApiOptions,
  type FakeScamAnswer,
  type FakeTransferApi,
  installFakeTransferApi,
  operationFromRpc,
} from '../../helpers/fakeTransferApi.ts'
import {
  ADDRESS,
  FEE_SHOWN,
  fillFormAndWaitForFee,
  fillFormWithFlaggedRecipient,
  givenChain,
  isDisabled,
  MAX_FEE_ETH,
  RECIPIENT,
  renderWallet,
  riskCheckbox,
  SCAM_ANSWER,
  SCAM_WARNING,
  signsWithTestKey,
  type User,
  walletOf,
} from '../../helpers/walletPage.tsx'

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

const TX_HASH = `0x${'ab'.repeat(32)}` as const
const ETHERSCAN_ADDRESS_URL = `https://sepolia.etherscan.io/address/${ADDRESS}`
const CHECKING_MESSAGE = 'The recipient is still being checked. Press Send again in a moment.'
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

function givenApi(options: FakeApiOptions = {}) {
  api = installFakeTransferApi(options)
  return api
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
  signsWithTestKey(passkey)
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
  renderWallet(wallet)

  await screen.findByText('0 ETH')
  expect(isDisabled('Send')).toBe(true)
})

it('shows the fee as the most it can cost, paid by you', async () => {
  givenApi()
  const user = userEvent.setup()
  renderWallet(wallet)

  await fillFormAndWaitForFee(user)

  expect(screen.getByText(new RegExp(`up to ${MAX_FEE_ETH} ETH, paid by you`))).toBeTruthy()
})

it('explains that there is not enough ETH, with the numbers, and does not open the passkey prompt', async () => {
  givenChain({ balance: '0.005' })
  givenApi()
  const user = userEvent.setup()
  renderWallet(wallet)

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
  renderWallet(wallet)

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
  renderWallet(wallet)
  await user.type(screen.getByLabelText('Recipient'), RECIPIENT)
  await user.type(screen.getByLabelText('Amount (ETH)'), '0.01')

  await screen.findByText(QUOTE_FAILED)
  options.estimateFails = false
  await user.click(screen.getByRole('button', { name: 'Try again' }))

  await screen.findByText(FEE_SHOWN)
})

it('does not open the passkey prompt for a recipient that is not an address', async () => {
  givenApi()
  const user = userEvent.setup()
  renderWallet(wallet)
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
  renderWallet(wallet)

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
  renderWallet(wallet)

  await sendOnce(user)

  await screen.findByText(SUCCEEDED_MESSAGE)
  expect(screen.getByRole('link', { name: 'View on Etherscan' }).getAttribute('href')).toBe(
    etherscanTransactionUrl(TX_HASH),
  )
})

it('says it is waiting for a block while pending, with an Etherscan link to the wallet', async () => {
  givenApi()
  const user = userEvent.setup()
  renderWallet(wallet)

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
  renderWallet(wallet)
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
  renderWallet(wallet)

  await sendOnce(user)

  await screen.findByText(FAILED_MESSAGE)
  expect(screen.queryByText(SUCCEEDED_MESSAGE)).toBeNull()
})

it('says nothing was sent when a failed transfer has no transaction', async () => {
  givenApi({ statusOf: (hash) => ({ hash, status: 'failed', failureReason: 'refused' }) })
  const user = userEvent.setup()
  renderWallet(wallet)

  await sendOnce(user)

  await screen.findByText(NOT_SENT_MESSAGE)
  expect(screen.queryByText(FAILED_MESSAGE)).toBeNull()
})

it('says nothing was sent when the server answers 200 with a failed transfer that has no transaction', async () => {
  givenApi({ postAnswers: [{ status: 200, view: 'failed' }] })
  const user = userEvent.setup()
  renderWallet(wallet)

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
    renderWallet(wallet)

    await sendOnce(user)

    await screen.findByText(new RegExp(text.replace('.', '\\.')))
    expect(screen.getByText(new RegExp(NOTHING_SENT))).toBeTruthy()
  },
)

it('uses a fresh fee and nonce for the next Send after a refusal', async () => {
  vi.mocked(readNonce).mockResolvedValueOnce(0n).mockResolvedValue(1n)
  givenApi({ postAnswers: [{ status: 422 }] })
  const user = userEvent.setup()
  renderWallet(wallet)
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
  renderWallet(wallet)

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
  renderWallet(wallet)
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
  renderWallet(wallet)

  await sendOnce(user)

  await waitFor(() => expect(isDisabled('Send')).toBe(false))
  expect(api.posts).toHaveLength(0)
  expect(screen.queryByRole('alert')).toBeNull()
})

it('sends the first transfer with the factory data that deploys the wallet', async () => {
  givenChain({ balance: '1', deployed: false })
  givenApi()
  const user = userEvent.setup()
  renderWallet(wallet)

  await sendOnce(user)
  await screen.findByText(WAITING_MESSAGE)

  expect(api.posts[0]?.factory).toBe(FACTORY_ADDRESS.toLowerCase())
})

it('leaves the factory data out of a later transfer', async () => {
  givenApi()
  const user = userEvent.setup()
  renderWallet(wallet)

  await sendOnce(user)
  await screen.findByText(WAITING_MESSAGE)

  expect(api.posts[0]?.factory).toBeUndefined()
})

it('posts an operation that the wallet accepts, and that equals buildOperation with the same values', async () => {
  givenChain({ balance: '1', deployed: false })
  givenApi({ postAnswers: [{ status: 202 }] })
  const user = userEvent.setup()
  renderWallet(wallet)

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
  renderWallet(wallet)

  await sendOnce(user)
  await screen.findByText(WAITING_MESSAGE)

  expect(api.posts[0]?.nonce).toBe('0x5')
})

it('asks the bundler for a fresh fee on the refresh interval', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  givenApi()
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  renderWallet(wallet)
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
  renderWallet(wallet)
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
  renderWallet(wallet)
  await fillFormAndWaitForFee(user)
  await vi.advanceTimersByTimeAsync(QUOTE_MAX_AGE_MS + 1_000)

  await user.click(screen.getByRole('button', { name: 'Send' }))

  await screen.findByText(FEE_UPDATING)
  expect(signOperation).not.toHaveBeenCalled()
})

it('does not open the passkey prompt while the recipient is being checked, and says why', async () => {
  let release!: (answer: FakeScamAnswer) => void
  givenApi({
    scamCheckOf: () =>
      new Promise((resolve) => {
        release = resolve
      }),
  })
  const user = userEvent.setup()
  renderWallet(wallet)
  await fillFormAndWaitForFee(user)

  await user.click(screen.getByRole('button', { name: 'Send' }))

  await screen.findByText(CHECKING_MESSAGE)
  expect(signOperation).not.toHaveBeenCalled()
  expect(api.posts).toHaveLength(0)

  release({ decision: 'not_reported' })
  await waitFor(async () => {
    await user.click(screen.getByRole('button', { name: 'Send' }))
    expect(signOperation).toHaveBeenCalledTimes(1)
  })
})

it('does not open the passkey prompt for a flagged recipient until the risk is ticked', async () => {
  givenApi({ scamCheckOf: () => SCAM_ANSWER })
  const user = userEvent.setup()
  renderWallet(wallet)
  await fillFormWithFlaggedRecipient(user, RECIPIENT)

  expect(signOperation).not.toHaveBeenCalled()
  expect(isDisabled('Send')).toBe(true)

  await user.click(riskCheckbox())
  await user.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(api.posts).toHaveLength(1))
  expect(signOperation).toHaveBeenCalledTimes(1)
})

it('sends without a scam check when the page gives no recipient guard', async () => {
  givenApi()
  const user = userEvent.setup()
  render(
    <QueryProvider>
      <SendTransfer wallet={wallet} />
    </QueryProvider>,
  )

  await sendOnce(user)

  await waitFor(() => expect(api.posts).toHaveLength(1))
  expect(api.scamChecks).toHaveLength(0)
  expect(screen.queryByRole('button', { name: 'Try a scammer address' })).toBeNull()
})

it('does not open the passkey prompt when the form is submitted for an unticked flagged recipient', async () => {
  givenApi({ scamCheckOf: () => SCAM_ANSWER })
  const user = userEvent.setup()
  renderWallet(wallet)
  await fillFormWithFlaggedRecipient(user, RECIPIENT)

  fireEvent.submit(screen.getByRole('button', { name: 'Send' }).closest('form') as HTMLFormElement)

  expect(signOperation).not.toHaveBeenCalled()
  expect(api.posts).toHaveLength(0)
})

it('does not open the passkey prompt when the form is submitted while the recipient is being checked', async () => {
  givenApi({ scamCheckOf: () => new Promise(() => {}) })
  const user = userEvent.setup()
  renderWallet(wallet)
  await fillFormAndWaitForFee(user)

  fireEvent.submit(screen.getByRole('button', { name: 'Send' }).closest('form') as HTMLFormElement)

  await screen.findByText(CHECKING_MESSAGE)
  expect(signOperation).not.toHaveBeenCalled()
})

it('removes the still-being-checked message once the check answers', async () => {
  let release!: (answer: FakeScamAnswer) => void
  givenApi({
    scamCheckOf: () =>
      new Promise((resolve) => {
        release = resolve
      }),
  })
  const user = userEvent.setup()
  renderWallet(wallet)
  await fillFormAndWaitForFee(user)
  await user.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByText(CHECKING_MESSAGE)

  release(SCAM_ANSWER)

  await screen.findByText(SCAM_WARNING)
  expect(screen.queryByText(CHECKING_MESSAGE)).toBeNull()
})

it('does not show the still-being-checked message for a new recipient that Send was not pressed for', async () => {
  const OTHER_RECIPIENT = `0x${'44'.repeat(20)}`
  let release!: (answer: FakeScamAnswer) => void
  givenApi({
    scamCheckOf: (address) =>
      address.toLowerCase() === RECIPIENT
        ? new Promise((resolve) => {
            release = resolve
          })
        : new Promise(() => {}),
  })
  const user = userEvent.setup()
  renderWallet(wallet)
  await fillFormAndWaitForFee(user)
  await user.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByText(CHECKING_MESSAGE)
  release({ decision: 'not_reported' })
  await waitFor(() => expect(screen.queryByText(CHECKING_MESSAGE)).toBeNull())

  const recipient = screen.getByLabelText('Recipient')
  await user.clear(recipient)
  await user.type(recipient, OTHER_RECIPIENT)
  await waitFor(() => expect(api.scamChecks).toContain(OTHER_RECIPIENT))

  expect(screen.queryByText(CHECKING_MESSAGE)).toBeNull()
})
