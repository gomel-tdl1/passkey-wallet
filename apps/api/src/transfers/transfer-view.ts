import type { Transfer } from '../db/schema.ts'

const ETHERSCAN_TRANSACTION_URL = 'https://sepolia.etherscan.io/tx/'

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
    view.etherscanUrl = ETHERSCAN_TRANSACTION_URL + transfer.transactionHash
  }
  if (transfer.failureReason) view.failureReason = transfer.failureReason
  return view
}
