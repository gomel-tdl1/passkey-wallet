import { readFileSync } from 'node:fs'
import { ENTRY_POINT_ADDRESS, encodeInitData, getOperationHash } from '@passkey-wallet/shared'
import { TEST_GAS_AND_FEES } from '@passkey-wallet/shared/testing'
import { network } from 'hardhat'
import { type Address, encodeFunctionData, type Hex } from 'viem'
import {
  entryPoint09Abi,
  toPackedUserOperation,
  type UserOperation,
} from 'viem/account-abstraction'
import { generatePrivateKey, privateKeyToAddress } from 'viem/accounts'
import type { Passkey } from './passkey.ts'

// Enough gas for handleOps with one operation, including the wallet's deployment.
const HANDLE_OPS_GAS = 5_000_000n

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

// A fresh address with no balance. The key is random and created in memory only.
export function freshAddress(): Address {
  return privateKeyToAddress(generatePrivateKey())
}

// Sends `funded` wei to the wallet address and, if `deployed`, creates the wallet through the factory.
export async function createWallet(
  context: Context,
  passkey: Pick<Passkey, 'x' | 'y'>,
  options: { funded: bigint; deployed: boolean },
): Promise<Wallet> {
  const { factory, bundler, publicClient } = context
  const initData = encodeInitData(passkey.x, passkey.y)
  const address = await factory.read.predictAddress([initData])

  const fundHash = await bundler.sendTransaction({ to: address, value: options.funded })
  await publicClient.waitForTransactionReceipt({ hash: fundHash })

  if (options.deployed) {
    const deployHash = await factory.write.cloneAndInitialize([initData])
    await publicClient.waitForTransactionReceipt({ hash: deployHash })
  }

  return { address, initData }
}

// Builds an unsigned operation with any call data. Unlike buildOperation in packages/shared, it
// deploys through the factory of this local network, not the Sepolia one. feeMultiplier scales both
// fee fields, which makes a second operation with the same nonce a different operation that a
// bundler would prefer.
export function buildLocalOperation(
  context: Context,
  wallet: Wallet,
  fields: { nonce: bigint; callData: Hex; deploy?: boolean; feeMultiplier?: bigint },
): UserOperation<'0.9'> {
  const { gas, fees } = TEST_GAS_AND_FEES
  const multiplier = fields.feeMultiplier ?? 1n
  const operation: UserOperation<'0.9'> = {
    sender: wallet.address,
    nonce: fields.nonce,
    callData: fields.callData,
    ...gas,
    maxFeePerGas: fees.maxFeePerGas * multiplier,
    maxPriorityFeePerGas: fees.maxPriorityFeePerGas * multiplier,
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

// Signs the EntryPoint's hash of the operation with the passkey.
export function signOperation(
  passkey: Passkey,
  operation: UserOperation<'0.9'>,
  options?: { userVerified?: boolean },
): UserOperation<'0.9'> {
  return { ...operation, signature: passkey.sign(getOperationHash(operation), options) }
}

// Sends the operation to the real EntryPoint through handleOps, as a bundler would.
// A rejected operation makes the promise reject, so tests can check the error.
export async function submit(
  context: Context,
  operation: UserOperation<'0.9'>,
): Promise<{ success: boolean }> {
  const { bundler, publicClient } = context
  const hash = await bundler.writeContract({
    address: ENTRY_POINT_ADDRESS,
    abi: entryPoint09Abi,
    functionName: 'handleOps',
    args: [[toPackedUserOperation(operation)], bundler.account.address],
    gas: HANDLE_OPS_GAS,
  })
  const receipt = await publicClient.waitForTransactionReceipt({ hash })
  const events = await publicClient.getContractEvents({
    address: ENTRY_POINT_ADDRESS,
    abi: entryPoint09Abi,
    eventName: 'UserOperationEvent',
    fromBlock: receipt.blockNumber,
    toBlock: receipt.blockNumber,
  })
  const operationHash = getOperationHash(operation)
  const event = events.find((log) => log.args.userOpHash === operationHash)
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
