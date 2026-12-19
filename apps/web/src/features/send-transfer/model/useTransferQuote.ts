import { buildOperation, encodeInitData, type WalletRecord } from '@passkey-wallet/shared'
import { skipToken, useQuery } from '@tanstack/react-query'
import type { Address } from 'viem'
import {
  estimateGas,
  estimationSignature,
  fetchGasPrice,
  type GasLimits,
  type GasPrice,
  maxFeeOf,
  toRpcOperation,
} from '@/entities/transfer/index.ts'
import { readIsDeployed, readNonce } from '@/entities/wallet/index.ts'

// The gas limits sent with the first estimate. The bundler replaces them with its estimate.
const NO_GAS: GasLimits = { callGasLimit: 0n, verificationGasLimit: 0n, preVerificationGas: 0n }

export type TransferQuote = {
  nonce: bigint
  deploy?: { initData: `0x${string}` }
  gas: GasLimits
  fees: GasPrice
  maxFee: bigint
}

// Everything the operation needs that the chain and the bundler know, read just before it is built.
async function fetchQuote(
  wallet: WalletRecord,
  to: Address,
  value: bigint,
): Promise<TransferQuote> {
  const [nonce, deployed, fees] = await Promise.all([
    readNonce(wallet.address),
    readIsDeployed(wallet.address),
    fetchGasPrice(),
  ])
  const deploy = deployed
    ? undefined
    : { initData: encodeInitData(wallet.publicKeyX, wallet.publicKeyY) }
  const unsigned = buildOperation({
    sender: wallet.address,
    nonce,
    to,
    value,
    gas: NO_GAS,
    fees,
    deploy,
  })
  const estimateInput = {
    ...unsigned,
    signature: estimationSignature(window.location.origin),
  }
  const gas = await estimateGas(toRpcOperation(estimateInput))
  return { nonce, deploy, gas, fees, maxFee: maxFeeOf(gas, fees.maxFeePerGas) }
}

// The fee for one recipient and amount. It is worked out only once the form is complete.
export function useTransferQuote(
  wallet: WalletRecord,
  transfer: { to: Address; value: bigint } | undefined,
) {
  return useQuery({
    queryKey: ['transfer-quote', wallet.address, transfer?.to, transfer?.value.toString()],
    queryFn:
      transfer === undefined ? skipToken : () => fetchQuote(wallet, transfer.to, transfer.value),
    retry: false,
  })
}
