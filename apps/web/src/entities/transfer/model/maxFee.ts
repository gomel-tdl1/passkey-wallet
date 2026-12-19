import type { GasLimits } from './bundlerAnswers.ts'

// The most the network fee can cost: every gas unit the operation may use, at the highest fee per
// gas it allows. The network never charges more than this, so the page shows it as "paid by you".
export function maxFeeOf(gas: GasLimits, maxFeePerGas: bigint): bigint {
  return (gas.callGasLimit + gas.verificationGasLimit + gas.preVerificationGas) * maxFeePerGas
}
