import type { Hex } from 'viem'

export type WalletRecord = {
  passkeyId: string
  publicKeyX: Hex
  publicKeyY: Hex
  address: string
}

export type NewWallet = Pick<WalletRecord, 'passkeyId' | 'publicKeyX' | 'publicKeyY'>

// The server answered with an error status. The status tells the page whether to try again.
export class ApiError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`The server answered with status ${status}`)
    this.name = 'ApiError'
    this.status = status
  }
}

const SERVER_ERROR_FROM = 500

// A save that failed because the server or the network is down may succeed later. A refusal such
// as 409 will not, so the page does not retry it.
export function isTransientSaveError(error: unknown): boolean {
  if (error instanceof TypeError) return true
  return error instanceof ApiError && error.status >= SERVER_ERROR_FROM
}

export async function saveWallet(wallet: NewWallet): Promise<WalletRecord> {
  const response = await fetch('/api/wallets', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(wallet),
  })
  return readWallet(response)
}

export async function findWallet(passkeyId: string): Promise<WalletRecord> {
  const response = await fetch(`/api/wallets/${encodeURIComponent(passkeyId)}`)
  return readWallet(response)
}

async function readWallet(response: Response): Promise<WalletRecord> {
  if (!response.ok) throw new ApiError(response.status)
  return (await response.json()) as WalletRecord
}
