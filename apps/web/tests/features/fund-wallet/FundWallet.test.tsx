import type { WalletRecord } from '@passkey-wallet/shared'
import { newPasskey } from '@passkey-wallet/shared/testing'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { parseEther } from 'viem'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { QueryProvider } from '@/app/providers/QueryProvider.tsx'
import { readBalance } from '@/entities/wallet/api/chainReads.ts'
import { BALANCE_REFRESH_MS } from '@/entities/wallet/model/useWalletBalance.ts'
import { FundWallet } from '@/features/fund-wallet/index.ts'
import { SEPOLIA_FAUCETS } from '@/features/fund-wallet/model/faucets.ts'

vi.mock('@/entities/wallet/api/chainReads.ts', async (importOriginal) => {
  const { withMockedChainReads } = await import('../../helpers/chainModule.ts')
  return withMockedChainReads(
    await importOriginal<typeof import('@/entities/wallet/api/chainReads.ts')>(),
  )
})

const ADDRESS = `0x${'cd'.repeat(20)}` as const

function walletRecord(): WalletRecord {
  const passkey = newPasskey()
  return { passkeyId: 'passkey-1', publicKeyX: passkey.x, publicKeyY: passkey.y, address: ADDRESS }
}

function renderFund() {
  return render(
    <QueryProvider>
      <FundWallet wallet={walletRecord()} />
    </QueryProvider>,
  )
}

beforeEach(() => {
  vi.mocked(readBalance).mockResolvedValue(parseEther('0.25'))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.mocked(readBalance).mockReset()
  vi.unstubAllGlobals()
})

it('shows the balance in ETH', async () => {
  renderFund()

  await screen.findByText('0.25 ETH')
  expect(readBalance).toHaveBeenCalledWith(ADDRESS)
})

it('shows the address and copies it to the clipboard with the copy button', async () => {
  const user = userEvent.setup()
  const writeText = vi.fn(() => Promise.resolve())
  vi.stubGlobal('navigator', { clipboard: { writeText } })
  renderFund()

  await user.click(screen.getByRole('button', { name: 'Copy address' }))

  expect(writeText).toHaveBeenCalledWith(ADDRESS)
  await screen.findByText('Copied')
})

it('reads the balance again on its own, every refresh interval', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  renderFund()
  await waitFor(() => expect(readBalance).toHaveBeenCalledTimes(1))

  await act(() => vi.advanceTimersByTimeAsync(BALANCE_REFRESH_MS))

  expect(readBalance).toHaveBeenCalledTimes(2)
})

it('links to each public faucet, with a note that faucets have their own rules', () => {
  renderFund()

  expect(screen.getByText(/faucets have their own rules/)).toBeTruthy()
  for (const faucet of SEPOLIA_FAUCETS) {
    const link = screen.getByRole('link', { name: faucet.name })
    expect(link.getAttribute('href')).toBe(faucet.url)
    expect(link.getAttribute('target')).toBe('_blank')
  }
})
