import { z } from 'zod'
import type { JsonRpcResponse } from '../bundler/bundler.service.ts'
import { bytes32Schema } from '../common/hex.schemas.ts'

const receiptSchema = z.object({
  userOpHash: z.string(),
  success: z.boolean(),
  receipt: z.object({ transactionHash: bytes32Schema }),
})

// What a receipt says: the operation was executed, and whether its call succeeded or reverted.
export type Receipt = { success: boolean; transactionHash: string }

// What one question for a receipt told us. "none" is the bundler's clear "no receipt yet".
// "unclear" is everything else that is not a receipt for this operation: no answer, a JSON-RPC
// error, a malformed result, or a receipt for another operation.
export type ReceiptAnswer =
  { kind: 'receipt'; receipt: Receipt } | { kind: 'none' } | { kind: 'unclear' }

export const NO_RECEIPT: ReceiptAnswer = { kind: 'none' }
export const UNCLEAR_RECEIPT: ReceiptAnswer = { kind: 'unclear' }

// Reads the bundler's answer to eth_getUserOperationReceipt for the operation with this hash.
export function toReceiptAnswer(answer: JsonRpcResponse, hash: string): ReceiptAnswer {
  if ('error' in answer) return UNCLEAR_RECEIPT
  if (answer.result === null) return NO_RECEIPT
  const parsed = receiptSchema.safeParse(answer.result)
  if (!parsed.success || parsed.data.userOpHash.toLowerCase() !== hash) return UNCLEAR_RECEIPT
  const { success, receipt } = parsed.data
  return {
    kind: 'receipt',
    receipt: { success, transactionHash: receipt.transactionHash.toLowerCase() },
  }
}
