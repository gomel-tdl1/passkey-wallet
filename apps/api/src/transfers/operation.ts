import { buildOperation, decodeTransfer, encodeInitData } from '@passkey-wallet/shared'
import { type Address, type Hex, zeroAddress } from 'viem'
import type { UserOperation } from 'viem/account-abstraction'
import type { Wallet } from '../db/schema.ts'
import type { RpcOperation } from './transfers.schemas.ts'

// The fields that the wallet's signed operation must carry exactly as a plain transfer does.
const COMPARED_FIELDS = [
  'sender',
  'nonce',
  'callData',
  'callGasLimit',
  'verificationGasLimit',
  'preVerificationGas',
  'maxFeePerGas',
  'maxPriorityFeePerGas',
  'factory',
  'factoryData',
] as const

// The posted JSON-RPC hex form, as the viem operation that hashing and signature checks expect.
export function toOperation(rpc: RpcOperation): UserOperation<'0.9'> {
  const operation: UserOperation<'0.9'> = {
    sender: rpc.sender as Address,
    nonce: BigInt(rpc.nonce),
    callData: rpc.callData as Hex,
    callGasLimit: BigInt(rpc.callGasLimit),
    verificationGasLimit: BigInt(rpc.verificationGasLimit),
    preVerificationGas: BigInt(rpc.preVerificationGas),
    maxFeePerGas: BigInt(rpc.maxFeePerGas),
    maxPriorityFeePerGas: BigInt(rpc.maxPriorityFeePerGas),
    signature: rpc.signature as Hex,
  }
  if (rpc.factory !== undefined && rpc.factoryData !== undefined) {
    operation.factory = rpc.factory as Address
    operation.factoryData = rpc.factoryData as Hex
  }
  return operation
}

// The saved passkey of a wallet. The database stores the coordinates as lower-case 32-byte hex.
export function publicKeyOf(wallet: Wallet): { x: Hex; y: Hex } {
  return { x: wallet.publicKeyX as Hex, y: wallet.publicKeyY as Hex }
}

function lowerCase(value: unknown): unknown {
  return typeof value === 'string' ? value.toLowerCase() : value
}

// True only when the operation is one plain ETH transfer, built the way this app builds it. The
// operation is rebuilt from what it says, and every field except the signature must match.
export function isPlainTransfer(operation: UserOperation<'0.9'>, wallet: Wallet): boolean {
  const call = decodeTransfer(operation.callData)
  if (!call || call.value === 0n || call.to === zeroAddress) return false

  const { x, y } = publicKeyOf(wallet)
  const rebuilt = buildOperation({
    sender: operation.sender,
    nonce: operation.nonce,
    to: call.to,
    value: call.value,
    gas: {
      callGasLimit: operation.callGasLimit,
      verificationGasLimit: operation.verificationGasLimit,
      preVerificationGas: operation.preVerificationGas,
    },
    fees: {
      maxFeePerGas: operation.maxFeePerGas,
      maxPriorityFeePerGas: operation.maxPriorityFeePerGas,
    },
    deploy: operation.factory !== undefined ? { initData: encodeInitData(x, y) } : undefined,
  })

  return COMPARED_FIELDS.every((field) => lowerCase(operation[field]) === lowerCase(rebuilt[field]))
}
