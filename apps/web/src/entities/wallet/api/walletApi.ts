import { type NewWallet, parseWalletRecord, type WalletRecord } from '@passkey-wallet/shared'
import { ApiError, UnexpectedResponseError } from '@/shared/api/index.ts'

export async function saveWallet(wallet: NewWallet): Promise<WalletRecord> {
  const response = await fetch('/api/wallets', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(wallet),
  })
  return readWallet(response, wallet.passkeyId)
}

export async function findWallet(passkeyId: string): Promise<WalletRecord> {
  const response = await fetch(`/api/wallets/${encodeURIComponent(passkeyId)}`)
  return readWallet(response, passkeyId)
}

// The answer must be the wallet that was asked for, with well-formed keys and address.
async function readWallet(response: Response, passkeyId: string): Promise<WalletRecord> {
  if (!response.ok) throw new ApiError(response.status)
  const wallet = parseWalletRecord(await response.json())
  if (!wallet || wallet.passkeyId !== passkeyId) throw new UnexpectedResponseError()
  return wallet
}
