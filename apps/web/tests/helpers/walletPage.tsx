import {
  encodeWebAuthnSignature,
  getOperationHash,
  type WalletRecord,
} from '@passkey-wallet/shared'
import { signChallenge as signWithKey, type TestPasskey } from '@passkey-wallet/shared/testing'
import { render, screen, waitFor } from '@testing-library/react'
import type { userEvent } from '@testing-library/user-event'
import { parseEther } from 'viem'
import { expect, vi } from 'vitest'
import { QueryProvider } from '@/app/providers/QueryProvider.tsx'
import { readBalance } from '@/entities/wallet/api/chainReads.ts'
import { readIsDeployed, readNonce } from '@/entities/wallet/index.ts'
import { WalletPage } from '@/pages/wallet/index.ts'
import { signOperation } from '@/shared/lib/passkey/index.ts'
import type { FakeScamAnswer } from './fakeTransferApi.ts'

// Helpers for tests that render the wallet page. Each test file mocks the passkey and chain modules
// itself, because vitest hoists vi.mock per file; these helpers use the mocks that file set up.

export const PASSKEY_ID = 'passkey-1'
export const ADDRESS = `0x${'cd'.repeat(20)}` as const
export const RECIPIENT = `0x${'11'.repeat(20)}` as const
// The fee of the fake estimate at the fast tier: (120k + 620k + 60k) gas at 3 gwei. The 620k includes
// the padding for the placeholder signature.
export const MAX_FEE_ETH = '0.0024'
export const FEE_SHOWN = new RegExp(`Network fee: up to ${MAX_FEE_ETH} ETH`)
// What the API answers for a flagged address: the GoPlus finding and the demo list finding.
export const SCAM_ANSWER: FakeScamAnswer = {
  decision: 'scam',
  findings: [
    {
      provider: 'GoPlus',
      reasons: ['Reported for stealing attacks', 'Reported for phishing activities'],
      sources: ['SlowMist', 'BlockSec'],
    },
    {
      provider: 'Demo list',
      reasons: ['Sample scam address for trying the warning. Sending here loses the ETH.'],
      sources: ['Passkey Wallet demo list'],
    },
  ],
}
export const SCAM_WARNING = 'This address has been reported as a scam.'
export const UNDERSTOOD = 'I understand the risk'

export function walletOf(deployedPasskey: TestPasskey): WalletRecord {
  return {
    passkeyId: PASSKEY_ID,
    publicKeyX: deployedPasskey.x,
    publicKeyY: deployedPasskey.y,
    address: ADDRESS,
  }
}

// The passkey signs the operation's hash with the test's key, as Face ID would.
export function signsWithTestKey(passkey: TestPasskey) {
  vi.mocked(signOperation).mockImplementation(async (operation) => {
    return encodeWebAuthnSignature(signWithKey(passkey.privateKey, getOperationHash(operation)))
  })
}

export function givenChain({ balance, deployed = true }: { balance: string; deployed?: boolean }) {
  vi.mocked(readBalance).mockResolvedValue(parseEther(balance))
  vi.mocked(readNonce).mockResolvedValue(0n)
  vi.mocked(readIsDeployed).mockResolvedValue(deployed)
}

export function renderWallet(wallet: WalletRecord) {
  return render(
    <QueryProvider>
      <WalletPage wallet={wallet} />
    </QueryProvider>,
  )
}

// Fills in the form with a flagged recipient, and waits until its warning and the fee show.
export async function fillFormWithFlaggedRecipient(user: User, recipient: string, amount = '0.01') {
  await user.type(screen.getByLabelText('Recipient'), recipient)
  await user.type(screen.getByLabelText('Amount (ETH)'), amount)
  await screen.findByText(SCAM_WARNING)
  await screen.findByText(FEE_SHOWN)
}

export function riskCheckbox() {
  return screen.getByRole('checkbox', { name: UNDERSTOOD }) as HTMLInputElement
}

export function isDisabled(name: string): boolean {
  return (screen.getByRole('button', { name }) as HTMLButtonElement).disabled
}

export type User = ReturnType<typeof userEvent.setup>

// Fills in the form and waits until the fee is known and Send can be pressed.
export async function fillFormAndWaitForFee(user: User, amount = '0.01') {
  await user.type(screen.getByLabelText('Recipient'), RECIPIENT)
  await user.type(screen.getByLabelText('Amount (ETH)'), amount)
  await screen.findByText(FEE_SHOWN)
  await waitFor(() => expect(isDisabled('Send')).toBe(false))
}
