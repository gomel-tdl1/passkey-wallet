import { parseWalletRecord, type WalletRecord } from '@passkey-wallet/shared'

export type NewWallet = Pick<WalletRecord, 'passkeyId' | 'publicKeyX' | 'publicKeyY'>

// The server answered, but not with a wallet the page can use.
export class UnexpectedResponseError extends Error {
  constructor() {
    super('The server answered with a wallet the page could not read')
    this.name = 'UnexpectedResponseError'
  }
}

// The server answered with an error status. The status tells the page whether to try again.
export class ApiError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`The server answered with status ${status}`)
    this.name = 'ApiError'
    this.status = status
  }
}

// Status codes from RFC 9110, section 15: the names and the classes the page checks for.
const HTTP_NOT_FOUND = 404 // section 15.5.5
const HTTP_CONFLICT = 409 // section 15.5.10
const HTTP_SERVER_ERROR = 500 // the 5xx class, section 15.6

export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === HTTP_NOT_FOUND
}

export function isConflict(error: unknown): boolean {
  return error instanceof ApiError && error.status === HTTP_CONFLICT
}

// A save that failed because the server or the network is down may succeed later. A refusal such
// as 409 will not, so the page does not retry it.
export function isTransientSaveError(error: unknown): boolean {
  if (error instanceof TypeError) return true
  return error instanceof ApiError && error.status >= HTTP_SERVER_ERROR
}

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
