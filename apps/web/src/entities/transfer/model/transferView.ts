import { BYTES32_HEX_PATTERN } from '@passkey-wallet/shared'
import type { Hex } from 'viem'

export type TransferStatus = 'pending' | 'succeeded' | 'failed'

// What the API says about a transfer. Only what really happened is shown.
export type TransferView = {
  hash: Hex
  status: TransferStatus
  transactionHash?: Hex
  etherscanUrl?: string
  failureReason?: string
}

const STATUSES: readonly string[] = ['pending', 'succeeded', 'failed']

function isStatus(value: unknown): value is TransferStatus {
  return typeof value === 'string' && STATUSES.includes(value)
}

function isHash(value: unknown): value is Hex {
  return typeof value === 'string' && BYTES32_HEX_PATTERN.test(value)
}

// Checks an answer from the API before the page uses it. Undefined when a field is malformed.
export function parseTransferView(value: unknown): TransferView | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { hash, status, transactionHash, etherscanUrl, failureReason } = value as Record<
    string,
    unknown
  >
  if (!isHash(hash) || !isStatus(status)) return undefined
  if (transactionHash !== undefined && !isHash(transactionHash)) return undefined
  return { hash, status, transactionHash, etherscanUrl, failureReason } as TransferView
}

// A status that no receipt can change any more. Pending is the only open one.
export function isFinalStatus(view: TransferView | undefined): boolean {
  return view?.status === 'succeeded' || view?.status === 'failed'
}
