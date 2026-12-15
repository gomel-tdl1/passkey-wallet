import { readFileSync } from 'node:fs'
import { network } from 'hardhat'
import {
  type Address,
  encodeAbiParameters,
  encodeFunctionData,
  type Hex,
  pad,
  parseAbi,
  parseEther,
} from 'viem'
import {
  entryPoint09Abi,
  getUserOperationHash,
  toPackedUserOperation,
  type UserOperation,
} from 'viem/account-abstraction'
import type { Passkey } from './passkey.ts'

export const ENTRY_POINT_ADDRESS: Address = '0x433709009B8330FDa32311DF1C2AFA402eD8D009'
const CHAIN_ID = 11155111

const executeAbi = parseAbi(['function execute(bytes32 mode, bytes executionData)'])
// ERC-7579 batch mode: call type 0x01 in the first byte, the rest zero.
const BATCH_MODE = pad('0x01', { dir: 'right', size: 32 })

// Code of EntryPoint v0.9 and its SenderCreator, fetched from Sepolia by scripts/fetch-entry-point.ts.
const entryPointFixture = JSON.parse(
  readFileSync(new URL('../fixtures/entry-point-v09.json', import.meta.url), 'utf8'),
) as Record<Address, Hex>

export async function setup() {
  const { viem, networkHelpers } = await network.create('local')
  const publicClient = await viem.getPublicClient()
  const [bundler] = await viem.getWalletClients()
  if (!bundler) throw new Error('The test network has no accounts')

  for (const [address, code] of Object.entries(entryPointFixture)) {
    await networkHelpers.setCode(address, code)
  }

  const implementation = await viem.deployContract('PasskeyWallet')
  const factory = await viem.deployContract('AccountFactory', [implementation.address])

  return { viem, networkHelpers, publicClient, bundler, implementation, factory }
}

export type Context = Awaited<ReturnType<typeof setup>>

export type Wallet = { address: Address; initData: Hex }

// Sends `funded` wei to the wallet address and, if `deployed`, creates the wallet through the factory.
export async function createWallet(
  context: Context,
  passkey: Passkey,
  options: { funded: bigint; deployed: boolean },
): Promise<Wallet> {
  const { factory, implementation, bundler, publicClient } = context
  const initData = encodeFunctionData({
    abi: implementation.abi,
    functionName: 'initializeWebAuthn',
    args: [passkey.x, passkey.y],
  })
  const address = await factory.read.predictAddress([initData])

  const fundHash = await bundler.sendTransaction({ to: address, value: options.funded })
  await publicClient.waitForTransactionReceipt({ hash: fundHash })

  if (options.deployed) {
    const deployHash = await factory.write.cloneAndInitialize([initData])
    await publicClient.waitForTransactionReceipt({ hash: deployHash })
  }

  return { address, initData }
}

export type Call = { to: Address; value: bigint; data?: Hex }

// Encodes calls as the executionData of a batch, the second argument of execute.
export function encodeBatch(calls: Call[]): Hex {
  return encodeAbiParameters(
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
    [calls.map((call) => ({ to: call.to, value: call.value, data: call.data ?? '0x' }))],
  )
}

// Encodes a batch for the wallet's execute(mode, executionData) function.
export function encodeExecute(calls: Call[]): Hex {
  return encodeFunctionData({
    abi: executeAbi,
    functionName: 'execute',
    args: [BATCH_MODE, encodeBatch(calls)],
  })
}

// Calls the wallet's execute directly, as if the EntryPoint sent it. No signature is needed.
// A revert reaches the caller, so tests can check it.
export function asEntryPoint(context: Context, wallet: Wallet) {
  return {
    async execute(calls: Call[]): Promise<void> {
      await context.networkHelpers.impersonateAccount(ENTRY_POINT_ADDRESS)
      await context.networkHelpers.setBalance(ENTRY_POINT_ADDRESS, parseEther('10'))
      const contract = await context.viem.getContractAt('PasskeyWallet', wallet.address)
      const hash = await contract.write.execute([BATCH_MODE, encodeBatch(calls)], {
        account: ENTRY_POINT_ADDRESS,
      })
      await context.publicClient.waitForTransactionReceipt({ hash })
    },
  }
}

// Builds an unsigned operation. feeMultiplier scales both fee fields, which makes a second
// operation with the same nonce a different operation that a bundler would prefer.
export function buildOperation(
  context: Context,
  wallet: Wallet,
  fields: { nonce: bigint; callData: Hex; deploy?: boolean; feeMultiplier?: bigint },
): UserOperation {
  const multiplier = fields.feeMultiplier ?? 1n
  const operation: UserOperation = {
    sender: wallet.address,
    nonce: fields.nonce,
    callData: fields.callData,
    callGasLimit: 300000n,
    verificationGasLimit: 1000000n,
    preVerificationGas: 100000n,
    maxFeePerGas: 2_000_000_000n * multiplier,
    maxPriorityFeePerGas: 1_000_000_000n * multiplier,
    signature: '0x',
  }

  if (fields.deploy) {
    operation.factory = context.factory.address
    operation.factoryData = encodeFunctionData({
      abi: context.factory.abi,
      functionName: 'cloneAndInitialize',
      args: [wallet.initData],
    })
  }

  return operation
}

function userOperationHash(operation: UserOperation): Hex {
  return getUserOperationHash({
    chainId: CHAIN_ID,
    entryPointAddress: ENTRY_POINT_ADDRESS,
    entryPointVersion: '0.9',
    userOperation: operation,
  })
}

// Signs the EntryPoint's hash of the operation with the passkey.
export function signOperation(
  passkey: Passkey,
  operation: UserOperation,
  options?: { userVerified?: boolean },
): UserOperation {
  return { ...operation, signature: passkey.sign(userOperationHash(operation), options) }
}

// Sends the operation to the real EntryPoint through handleOps, as a bundler would.
// A rejected operation makes the promise reject, so tests can check the error.
export async function submit(
  context: Context,
  operation: UserOperation,
): Promise<{ success: boolean }> {
  const { bundler, publicClient } = context
  const hash = await bundler.writeContract({
    address: ENTRY_POINT_ADDRESS,
    abi: entryPoint09Abi,
    functionName: 'handleOps',
    args: [[toPackedUserOperation(operation)], bundler.account.address],
    gas: 5000000n,
  })
  const receipt = await publicClient.waitForTransactionReceipt({ hash })
  const events = await publicClient.getContractEvents({
    address: ENTRY_POINT_ADDRESS,
    abi: entryPoint09Abi,
    eventName: 'UserOperationEvent',
    fromBlock: receipt.blockNumber,
    toBlock: receipt.blockNumber,
  })
  const hashOfOperation = userOperationHash(operation)
  const event = events.find((log) => log.args.userOpHash === hashOfOperation)
  if (!event) throw new Error('handleOps did not emit UserOperationEvent for this operation')
  if (event.args.success === undefined) throw new Error('UserOperationEvent has no success flag')

  return { success: event.args.success }
}

// Asserts that handleOps rejects the operation with FailedOp(0, reason), the EntryPoint's error.
export async function expectFailedOp(
  context: Context,
  promise: Promise<unknown>,
  reason: string,
): Promise<void> {
  await context.viem.assertions.revertWithCustomErrorWithArgs(
    promise,
    { address: ENTRY_POINT_ADDRESS, abi: entryPoint09Abi },
    'FailedOp',
    [0n, reason],
  )
}
