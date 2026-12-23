import type { WalletRecord } from '@passkey-wallet/shared'
import { newPasskey } from '@passkey-wallet/shared/testing'
import { cleanup, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { readBalance } from '@/entities/wallet/api/chainReads.ts'
import { readIsDeployed, readNonce } from '@/entities/wallet/index.ts'
import { isPasskeySupported, signOperation } from '@/shared/lib/passkey/index.ts'
import {
  type FakeApiOptions,
  type FakeScamAnswer,
  type FakeTransferApi,
  installFakeTransferApi,
} from '../../helpers/fakeTransferApi.ts'
import {
  fillFormAndWaitForFee,
  givenChain,
  isDisabled,
  MAX_FEE_ETH,
  RECIPIENT,
  renderWallet,
  SCAM_ANSWER,
  SCAM_WARNING,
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

const SCAM_ADDRESS = `0x${'22'.repeat(20)}` as const
const OTHER_SCAM_ADDRESS = `0x${'33'.repeat(20)}` as const
// Written out, not imported: the form must show the demo address in this exact checksum form.
const DEMO_IN_FORM = '0x5Ca1Ab1e00000000000000000000000000000000'
const UNKNOWN_MESSAGE = "We couldn't fully check this address."
const UNDERSTOOD = 'I understand the risk'
const DEMO_REASON = 'Sample scam address for trying the warning. Sending here loses the ETH.'
const FLAGGED_ADDRESSES = [SCAM_ADDRESS, OTHER_SCAM_ADDRESS, DEMO_IN_FORM].map((address) =>
  address.toLowerCase(),
)

let api: FakeTransferApi
let wallet: WalletRecord

// The flagged addresses are a scam, every other address is not reported.
function answerFor(address: string): FakeScamAnswer {
  return FLAGGED_ADDRESSES.includes(address.toLowerCase())
    ? SCAM_ANSWER
    : { decision: 'not_reported' }
}

function givenApi(options: FakeApiOptions = { scamCheckOf: answerFor }) {
  api = installFakeTransferApi(options)
  return api
}

function untickedBox() {
  return screen.getByRole('checkbox', { name: UNDERSTOOD }) as HTMLInputElement
}

beforeEach(() => {
  vi.mocked(isPasskeySupported).mockReturnValue(true)
  wallet = walletOf(newPasskey())
  givenChain({ balance: '1' })
})

afterEach(() => {
  cleanup()
  vi.mocked(signOperation).mockReset()
  vi.mocked(readBalance).mockReset()
  vi.mocked(readNonce).mockReset()
  vi.mocked(readIsDeployed).mockReset()
  vi.unstubAllGlobals()
})

it('shows every reason and its sources, and an unticked "I understand the risk" box, for a scam address', async () => {
  givenApi()
  const user = userEvent.setup()
  renderWallet(wallet)
  await user.type(screen.getByLabelText('Recipient'), SCAM_ADDRESS)
  await user.type(screen.getByLabelText('Amount (ETH)'), '0.01')

  await screen.findByText(SCAM_WARNING)
  await screen.findByText(new RegExp(`Network fee: up to ${MAX_FEE_ETH} ETH`))

  expect(screen.getByText('Reported for stealing attacks')).toBeTruthy()
  expect(screen.getByText('Reported for phishing activities')).toBeTruthy()
  expect(screen.getByText(DEMO_REASON)).toBeTruthy()
  expect(screen.getByText('GoPlus')).toBeTruthy()
  expect(screen.getByText('Demo list')).toBeTruthy()
  expect(screen.getByText('Sources: SlowMist, BlockSec')).toBeTruthy()
  expect(screen.getByText('Sources: Passkey Wallet demo list')).toBeTruthy()
  expect(untickedBox().checked).toBe(false)
  expect(isDisabled('Send')).toBe(true)
})

it('enables Send once the risk is ticked', async () => {
  givenApi()
  const user = userEvent.setup()
  renderWallet(wallet)
  await user.type(screen.getByLabelText('Recipient'), SCAM_ADDRESS)
  await user.type(screen.getByLabelText('Amount (ETH)'), '0.01')
  await screen.findByText(SCAM_WARNING)
  await screen.findByText(new RegExp(`Network fee: up to ${MAX_FEE_ETH} ETH`))

  await user.click(untickedBox())

  expect(untickedBox().checked).toBe(true)
  await waitFor(() => expect(isDisabled('Send')).toBe(false))
})

it('says it could not fully check an unknown address, and keeps Send enabled', async () => {
  givenApi({ scamCheckOf: () => ({ decision: 'unknown', unavailable: ['GoPlus'] }) })
  const user = userEvent.setup()
  renderWallet(wallet)

  await fillFormAndWaitForFee(user)

  expect(screen.getByText(UNKNOWN_MESSAGE)).toBeTruthy()
  expect(screen.queryByRole('checkbox')).toBeNull()
})

it('shows nothing for an address that is not reported, and never says safe', async () => {
  givenApi()
  const user = userEvent.setup()
  renderWallet(wallet)

  await fillFormAndWaitForFee(user)

  await waitFor(() => expect(api.scamChecks).toEqual([RECIPIENT]))
  expect(screen.queryByText(SCAM_WARNING)).toBeNull()
  expect(screen.queryByText(UNKNOWN_MESSAGE)).toBeNull()
  expect(screen.queryByText(/safe/i)).toBeNull()
  expect(screen.queryByRole('checkbox')).toBeNull()
})

it.each([
  ['a server error', { status: 500 }],
  ['a network error', new TypeError('Failed to fetch')],
  ['an answer that does not parse', { status: 200, body: { decision: 'safe' } }],
] as const)(
  'shows a failed check (%s) as unknown at once, without retrying',
  async (_name, answer) => {
    givenApi({ scamCheckOf: () => answer })
    const user = userEvent.setup()
    renderWallet(wallet)
    await user.type(screen.getByLabelText('Recipient'), RECIPIENT)
    await user.type(screen.getByLabelText('Amount (ETH)'), '0.01')

    // The default timeout is one second: a retry would hold the message back for longer.
    await screen.findByText(UNKNOWN_MESSAGE)
    expect(api.scamChecks).toHaveLength(1)

    await screen.findByText(new RegExp(`Network fee: up to ${MAX_FEE_ETH} ETH`))
    await waitFor(() => expect(isDisabled('Send')).toBe(false))
  },
)

it('clears the tick when the recipient changes to another flagged address', async () => {
  givenApi()
  const user = userEvent.setup()
  renderWallet(wallet)
  const recipient = screen.getByLabelText('Recipient')
  await user.type(recipient, SCAM_ADDRESS)
  await user.type(screen.getByLabelText('Amount (ETH)'), '0.01')
  await screen.findByText(SCAM_WARNING)
  await user.click(untickedBox())

  await user.clear(recipient)
  await user.type(recipient, OTHER_SCAM_ADDRESS)

  await screen.findByText(SCAM_WARNING)
  expect(untickedBox().checked).toBe(false)
  expect(isDisabled('Send')).toBe(true)
})

it('clears the tick when the same flagged address is typed again', async () => {
  givenApi()
  const user = userEvent.setup()
  renderWallet(wallet)
  const recipient = screen.getByLabelText('Recipient')
  await user.type(recipient, SCAM_ADDRESS)
  await user.type(screen.getByLabelText('Amount (ETH)'), '0.01')
  await user.click(await screen.findByRole('checkbox', { name: UNDERSTOOD }))

  await user.clear(recipient)
  await user.type(recipient, SCAM_ADDRESS)

  await screen.findByRole('checkbox', { name: UNDERSTOOD })
  expect(untickedBox().checked).toBe(false)
  expect(isDisabled('Send')).toBe(true)
})

it('fills in the demo address with Try a scammer address', async () => {
  givenApi()
  const user = userEvent.setup()
  renderWallet(wallet)

  await user.click(screen.getByRole('button', { name: 'Try a scammer address' }))

  expect((screen.getByLabelText('Recipient') as HTMLInputElement).value).toBe(DEMO_IN_FORM)
  await screen.findByText(SCAM_WARNING)
  expect(screen.getByText(DEMO_REASON)).toBeTruthy()
  expect(api.scamChecks[0]?.toLowerCase()).toBe(DEMO_IN_FORM.toLowerCase())
})
