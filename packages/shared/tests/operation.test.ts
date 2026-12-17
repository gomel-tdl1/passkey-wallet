import {
  decodeAbiParameters,
  decodeFunctionData,
  encodeAbiParameters,
  encodeFunctionData,
  getAddress,
  type Hex,
  pad,
} from 'viem'
import { getUserOperationHash } from 'viem/account-abstraction'
import { describe, expect, it } from 'vitest'
import { accountFactoryAbi, passkeyWalletAbi } from '../src/abis.ts'
import { FACTORY_ADDRESS } from '../src/chain.ts'
import {
  buildOperation,
  decodeTransfer,
  encodeInitData,
  encodeTransfer,
  getOperationHash,
  type OperationInput,
  SPONSORSHIP_ENABLED,
} from '../src/operation.ts'

const sender = '0x00000000000000000000000000000000000000aa'
const recipient = '0x00000000000000000000000000000000000000bb'
const x = pad('0x01', { size: 32 })
const y = pad('0x02', { size: 32 })

const input: OperationInput = {
  sender,
  nonce: 7n,
  to: recipient,
  value: 10n ** 16n,
  gas: { callGasLimit: 300000n, verificationGasLimit: 1000000n, preVerificationGas: 100000n },
  fees: { maxFeePerGas: 2_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n },
}

describe('buildOperation', () => {
  it('copies the sender, nonce, gas and fees, with an empty signature', () => {
    const operation = buildOperation(input)

    expect(operation.sender).toBe(sender)
    expect(operation.nonce).toBe(7n)
    expect(operation.callGasLimit).toBe(300000n)
    expect(operation.verificationGasLimit).toBe(1000000n)
    expect(operation.preVerificationGas).toBe(100000n)
    expect(operation.maxFeePerGas).toBe(2_000_000_000n)
    expect(operation.maxPriorityFeePerGas).toBe(1_000_000_000n)
    expect(operation.signature).toBe('0x')
  })

  it('encodes one plain ETH transfer through execute in batch mode', () => {
    const operation = buildOperation(input)
    const { functionName, args } = decodeFunctionData({
      abi: passkeyWalletAbi,
      data: operation.callData,
    })

    expect(functionName).toBe('execute')
    const [mode, executionData] = args as [`0x${string}`, `0x${string}`]
    expect(mode).toBe(pad('0x01', { dir: 'right', size: 32 }))

    const [calls] = decodeAbiParameters(
      [
        {
          type: 'tuple[]',
          components: [
            { name: 'to', type: 'address' },
            { name: 'value', type: 'uint256' },
            { name: 'data', type: 'bytes' },
          ],
        },
      ],
      executionData,
    )
    expect(calls).toEqual([{ to: recipient, value: 10n ** 16n, data: '0x' }])
  })

  it('has no factory fields when no deploy is given', () => {
    const operation = buildOperation(input)

    expect(operation.factory).toBeUndefined()
    expect(operation.factoryData).toBeUndefined()
  })

  it('deploys through the factory when deploy is given', () => {
    const initData = encodeInitData(x, y)
    const operation = buildOperation({ ...input, deploy: { initData } })

    expect(operation.factory).toBe(FACTORY_ADDRESS)
    expect(operation.factoryData).toBeDefined()
    const { functionName, args } = decodeFunctionData({
      abi: accountFactoryAbi,
      data: operation.factoryData ?? '0x',
    })
    expect(functionName).toBe('cloneAndInitialize')
    expect(args).toEqual([initData])
  })

  it('leaves the sponsor step off and sets no paymaster fields', () => {
    const operation = buildOperation({ ...input, deploy: { initData: encodeInitData(x, y) } })

    expect(SPONSORSHIP_ENABLED).toBe(false)
    expect(operation.paymaster).toBeUndefined()
    expect(operation.paymasterData).toBeUndefined()
    expect(operation.paymasterVerificationGasLimit).toBeUndefined()
    expect(operation.paymasterPostOpGasLimit).toBeUndefined()
  })
})

describe('encodeInitData', () => {
  it('encodes initializeWebAuthn(x, y)', () => {
    expect(encodeInitData(x, y)).toBe(
      encodeFunctionData({
        abi: passkeyWalletAbi,
        functionName: 'initializeWebAuthn',
        args: [x, y],
      }),
    )
  })
})

describe('getOperationHash', () => {
  it('equals viem getUserOperationHash for EntryPoint v0.9 on Sepolia', () => {
    const operation = buildOperation(input)

    expect(getOperationHash(operation)).toBe(
      getUserOperationHash({
        chainId: 11155111,
        entryPointAddress: '0x433709009B8330FDa32311DF1C2AFA402eD8D009',
        entryPointVersion: '0.9',
        userOperation: operation,
      }),
    )
  })
})

describe('decodeTransfer', () => {
  // decodeAbiParameters returns checksummed addresses, so the expected recipient is checksummed too.
  const call = { to: getAddress(recipient), value: 10n ** 16n }

  // Builds execute() calldata for any list of calls, so tests can make batches we never build.
  function executeWith(calls: { to: Hex; value: bigint; data: Hex }[]): Hex {
    const executionData = encodeAbiParameters(
      [
        {
          type: 'tuple[]',
          components: [
            { name: 'to', type: 'address' },
            { name: 'value', type: 'uint256' },
            { name: 'data', type: 'bytes' },
          ],
        },
      ],
      [calls],
    )
    const mode = pad('0x01', { dir: 'right', size: 32 })
    return encodeFunctionData({
      abi: passkeyWalletAbi,
      functionName: 'execute',
      args: [mode, executionData],
    })
  }

  it('reads back the recipient and amount of a transfer built here', () => {
    expect(decodeTransfer(encodeTransfer(call))).toEqual(call)
  })

  it('refuses a batch with two calls', () => {
    const data = executeWith([
      { to: recipient, value: 1n, data: '0x' },
      { to: recipient, value: 2n, data: '0x' },
    ])

    expect(decodeTransfer(data)).toBeUndefined()
  })

  it('refuses a call that has data', () => {
    const data = executeWith([{ to: recipient, value: 1n, data: '0x1234' }])

    expect(decodeTransfer(data)).toBeUndefined()
  })

  it('refuses another function of the wallet', () => {
    expect(
      decodeTransfer(encodeInitData(pad('0x01', { size: 32 }), pad('0x02', { size: 32 }))),
    ).toBeUndefined()
  })

  it('refuses bytes that are not calldata at all', () => {
    expect(decodeTransfer('0x1234')).toBeUndefined()
    expect(decodeTransfer('0x')).toBeUndefined()
  })
})
