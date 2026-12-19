import {
  buildOperation,
  encodeInitData,
  estimationSignature,
  VERIFICATION_GAS_PADDING,
  type WalletRecord,
} from '@passkey-wallet/shared'
import { skipToken, useQuery } from '@tanstack/react-query'
import type { Address, Hex } from 'viem'
import {
  estimateGas,
  fetchGasPrice,
  type GasLimits,
  type GasPrice,
  maxFeeOf,
  toRpcOperation,
} from '@/entities/transfer/index.ts'
import { readIsDeployed, readNonce } from '@/entities/wallet/index.ts'

// The gas limits sent with the first estimate. The bundler replaces them with its estimate.
const NO_GAS: GasLimits = { callGasLimit: 0n, verificationGasLimit: 0n, preVerificationGas: 0n }

// Pimlico commits to the gas it estimated for an operation for about 30 seconds (its FAQ, "preVerificationGas
// is not enough"). The fee is refreshed well inside that window.
export const QUOTE_REFRESH_MS = 10_000
// A fee older than this is not signed: the bundler may no longer accept its gas. It is kept under the
// 30 seconds that Pimlico commits to, with room for the request to reach the API.
export const QUOTE_MAX_AGE_MS = 20_000

export type TransferQuote = {
  nonce: bigint
  deploy?: { initData: Hex }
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
  const estimated = await estimateGas(
    toRpcOperation({ ...unsigned, signature: estimationSignature(window.location.origin) }),
  )
  // The estimate ran with the placeholder signature, which costs less than a real one. The padding is
  // counted in the fee, so the visitor sees the most it can cost.
  const gas = {
    ...estimated,
    verificationGasLimit: estimated.verificationGasLimit + VERIFICATION_GAS_PADDING,
  }
  return { nonce, deploy, gas, fees, maxFee: maxFeeOf(gas, fees.maxFeePerGas) }
}

// The fee for one recipient and amount. It is worked out only once the form is complete, and it is
// refreshed on its own while the form is open.
export function useTransferQuote(
  wallet: WalletRecord,
  transfer: { to: Address; value: bigint } | undefined,
) {
  return useQuery({
    queryKey: ['transfer-quote', wallet.address, transfer?.to, transfer?.value.toString()],
    queryFn:
      transfer === undefined ? skipToken : () => fetchQuote(wallet, transfer.to, transfer.value),
    refetchInterval: QUOTE_REFRESH_MS,
    retry: false,
  })
}
