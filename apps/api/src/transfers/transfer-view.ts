import { etherscanTransactionUrl } from '@passkey-wallet/shared'
import type { Transfer } from '../db/schema.ts'

// What the page sees about a transfer. Only what really happened is ever shown.
export type TransferView = {
  hash: string
  status: string
  transactionHash?: string
  etherscanUrl?: string
  failureReason?: string
}

export function toView(transfer: Transfer): TransferView {
  const view: TransferView = { hash: transfer.hash, status: transfer.status }
  if (transfer.transactionHash) {
    view.transactionHash = transfer.transactionHash
    view.etherscanUrl = etherscanTransactionUrl(transfer.transactionHash)
  }
  if (transfer.failureReason) view.failureReason = transfer.failureReason
  return view
}
