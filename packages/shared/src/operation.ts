import {
  type Address,
  decodeAbiParameters,
  decodeFunctionData,
  encodeAbiParameters,
  encodeFunctionData,
  type Hex,
  pad,
} from 'viem'
import { getUserOperationHash, type UserOperation } from 'viem/account-abstraction'
import { accountFactoryAbi, passkeyWalletAbi } from './abis.ts'
import { CHAIN_ID, ENTRY_POINT_ADDRESS, FACTORY_ADDRESS } from './chain.ts'
import { BYTES32_SIZE } from './hex.ts'

// The sponsor step is for a later paymaster. It stays off until that spec turns it on.
export const SPONSORSHIP_ENABLED = false

// ERC-7579 batch mode: call type 0x01 in the first byte, the rest zero.
const BATCH_MODE = pad('0x01', { dir: 'right', size: BYTES32_SIZE })

export function encodeInitData(x: Hex, y: Hex): Hex {
  return encodeFunctionData({
    abi: passkeyWalletAbi,
    functionName: 'initializeWebAuthn',
    args: [x, y],
  })
}

// The execution data of a batch: a list of calls, each with a target, an amount and data.
const CALL_LIST = [
  {
    type: 'tuple[]',
    components: [
      { name: 'to', type: 'address' },
      { name: 'value', type: 'uint256' },
      { name: 'data', type: 'bytes' },
    ],
  },
] as const

export type Call = { to: Address; value: bigint; data?: Hex }

// The wallet's execute() call data for a batch of calls. A call without data sends only ETH.
export function encodeExecute(calls: Call[]): Hex {
  const executionData = encodeAbiParameters(CALL_LIST, [
    calls.map((call) => ({ to: call.to, value: call.value, data: call.data ?? '0x' })),
  ])

  return encodeFunctionData({
    abi: passkeyWalletAbi,
    functionName: 'execute',
    args: [BATCH_MODE, executionData],
  })
}

// One plain ETH transfer, as the single call of a batch.
export function encodeTransfer(call: { to: Address; value: bigint }): Hex {
  return encodeExecute([call])
}

// The inverse of encodeTransfer. Returns undefined unless the call data is exactly one plain ETH
// transfer that encodeTransfer would build: a batch with two calls, a call with data, or another
// function gives undefined.
export function decodeTransfer(callData: Hex): { to: Address; value: bigint } | undefined {
  try {
    const decoded = decodeFunctionData({ abi: passkeyWalletAbi, data: callData })
    if (decoded.functionName !== 'execute') return undefined

    const [, executionData] = decoded.args
    const [calls] = decodeAbiParameters(CALL_LIST, executionData)
    const [call] = calls
    if (calls.length !== 1 || !call) return undefined
    const transfer = { to: call.to, value: call.value }

    return encodeTransfer(transfer).toLowerCase() === callData.toLowerCase() ? transfer : undefined
  } catch {
    return undefined
  }
}

export type OperationInput = {
  sender: Address
  nonce: bigint
  to: Address
  value: bigint
  gas: { callGasLimit: bigint; verificationGasLimit: bigint; preVerificationGas: bigint }
  fees: { maxFeePerGas: bigint; maxPriorityFeePerGas: bigint }
  deploy?: { initData: Hex }
}

export function buildOperation(input: OperationInput): UserOperation<'0.9'> {
  const operation: UserOperation<'0.9'> = {
    sender: input.sender,
    nonce: input.nonce,
    callData: encodeTransfer({ to: input.to, value: input.value }),
    callGasLimit: input.gas.callGasLimit,
    verificationGasLimit: input.gas.verificationGasLimit,
    preVerificationGas: input.gas.preVerificationGas,
    maxFeePerGas: input.fees.maxFeePerGas,
    maxPriorityFeePerGas: input.fees.maxPriorityFeePerGas,
    signature: '0x',
  }

  if (input.deploy) {
    operation.factory = FACTORY_ADDRESS
    operation.factoryData = encodeFunctionData({
      abi: accountFactoryAbi,
      functionName: 'cloneAndInitialize',
      args: [input.deploy.initData],
    })
  }

  return sponsor(operation)
}

// Returns the operation unchanged while sponsorship is off. No paymaster fields are set here yet.
function sponsor(operation: UserOperation<'0.9'>): UserOperation<'0.9'> {
  if (SPONSORSHIP_ENABLED) throw new Error('Sponsorship is not built yet')
  return operation
}

export function getOperationHash(operation: UserOperation<'0.9'>): Hex {
  return getUserOperationHash({
    chainId: CHAIN_ID,
    entryPointAddress: ENTRY_POINT_ADDRESS,
    entryPointVersion: '0.9',
    userOperation: operation,
  })
}
