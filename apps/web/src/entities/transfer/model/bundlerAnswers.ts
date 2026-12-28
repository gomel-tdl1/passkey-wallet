import { readField } from '@/shared/lib/json/index.ts'

export type GasPrice = { maxFeePerGas: bigint; maxPriorityFeePerGas: bigint }
export type GasLimits = {
  callGasLimit: bigint
  verificationGasLimit: bigint
  preVerificationGas: bigint
}

// A JSON-RPC quantity: hex with at least one digit. The bundler answers every number this way.
const QUANTITY_PATTERN = /^0x[0-9a-fA-F]+$/

function parseQuantity(value: unknown): bigint | undefined {
  if (typeof value !== 'string' || !QUANTITY_PATTERN.test(value)) return undefined
  return BigInt(value)
}

// The fast tier is the one Pimlico's own examples use, so the operation is included soon. The fee
// the page shows is computed from this tier, so the visitor sees the most it can cost.
export function parseGasPrice(answer: unknown): GasPrice | undefined {
  const fast = readField(answer, 'fast')
  const maxFeePerGas = parseQuantity(readField(fast, 'maxFeePerGas'))
  const maxPriorityFeePerGas = parseQuantity(readField(fast, 'maxPriorityFeePerGas'))
  if (maxFeePerGas === undefined || maxPriorityFeePerGas === undefined) return undefined
  return { maxFeePerGas, maxPriorityFeePerGas }
}

export function parseGasEstimate(answer: unknown): GasLimits | undefined {
  const callGasLimit = parseQuantity(readField(answer, 'callGasLimit'))
  const verificationGasLimit = parseQuantity(readField(answer, 'verificationGasLimit'))
  const preVerificationGas = parseQuantity(readField(answer, 'preVerificationGas'))
  if (
    callGasLimit === undefined ||
    verificationGasLimit === undefined ||
    preVerificationGas === undefined
  ) {
    return undefined
  }
  return { callGasLimit, verificationGasLimit, preVerificationGas }
}
