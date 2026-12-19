import { type Address, type Hex, numberToHex } from 'viem'
import type { UserOperation } from 'viem/account-abstraction'

// The signed operation in the JSON-RPC hex form that POST /api/transfers takes. Every number is a
// lower-case quantity with no leading zeros, as the API's schema requires.
export type RpcOperation = {
  sender: Address
  nonce: Hex
  callData: Hex
  callGasLimit: Hex
  verificationGasLimit: Hex
  preVerificationGas: Hex
  maxFeePerGas: Hex
  maxPriorityFeePerGas: Hex
  signature: Hex
  factory?: Address
  factoryData?: Hex
}

export function toRpcOperation(operation: UserOperation<'0.9'>): RpcOperation {
  const rpc: RpcOperation = {
    sender: operation.sender.toLowerCase() as Address,
    nonce: numberToHex(operation.nonce),
    callData: operation.callData,
    callGasLimit: numberToHex(operation.callGasLimit),
    verificationGasLimit: numberToHex(operation.verificationGasLimit),
    preVerificationGas: numberToHex(operation.preVerificationGas),
    maxFeePerGas: numberToHex(operation.maxFeePerGas),
    maxPriorityFeePerGas: numberToHex(operation.maxPriorityFeePerGas),
    signature: operation.signature,
  }
  // Only a first operation deploys the wallet, so only it carries the factory fields.
  if (operation.factory !== undefined && operation.factoryData !== undefined) {
    rpc.factory = operation.factory.toLowerCase() as Address
    rpc.factoryData = operation.factoryData
  }
  return rpc
}
