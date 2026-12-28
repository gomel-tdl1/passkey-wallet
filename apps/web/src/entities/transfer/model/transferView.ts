import { BYTES32_HEX_PATTERN } from '@passkey-wallet/shared'
import type { Hex } from 'viem'
import { readField } from '@/shared/lib/json/index.ts'

export type TransferStatus = 'pending' | 'succeeded' | 'failed'

// What the API says about a transfer. The page shows the status, and links the transaction by its
// hash itself rather than trusting a URL from the server.
export type TransferView = {
  hash: Hex
  status: TransferStatus
  transactionHash?: Hex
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
  const hash = readField(value, 'hash')
  const status = readField(value, 'status')
  const transactionHash = readField(value, 'transactionHash')
  if (!isHash(hash) || !isStatus(status)) return undefined
  if (transactionHash !== undefined && !isHash(transactionHash)) return undefined
  return { hash, status, transactionHash: transactionHash as Hex | undefined }
}

// A status that no receipt can change any more. Pending is the only open one.
export function isFinalStatus(view: TransferView | undefined): boolean {
  return view?.status === 'succeeded' || view?.status === 'failed'
}
