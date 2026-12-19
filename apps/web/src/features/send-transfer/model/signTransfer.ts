import { buildOperation, getOperationHash, type WalletRecord } from '@passkey-wallet/shared'
import type { Address, Hex } from 'viem'
import { type RpcOperation, toRpcOperation } from '@/entities/transfer/index.ts'
import { signOperation } from '@/shared/lib/passkey/index.ts'
import type { TransferQuote } from './useTransferQuote.ts'

export type SignedTransfer = { hash: Hex; rpc: RpcOperation }

// Builds the operation from the quote and has the passkey sign it, once. The hash is what the page
// follows afterwards, so it is computed here from the same operation.
export async function signTransfer(
  wallet: WalletRecord,
  intent: { to: Address; value: bigint },
  quote: TransferQuote,
): Promise<SignedTransfer> {
  const operation = buildOperation({
    sender: wallet.address,
    nonce: quote.nonce,
    to: intent.to,
    value: intent.value,
    gas: quote.gas,
    fees: quote.fees,
    deploy: quote.deploy,
  })
  const signature = await signOperation(operation, wallet.passkeyId)
  return {
    hash: getOperationHash(operation),
    rpc: toRpcOperation({ ...operation, signature }),
  }
}
