import assert from 'node:assert/strict'
import { test } from 'node:test'
import { decodeErrorResult, parseEther } from 'viem'
import { entryPoint09Abi, type UserOperation } from 'viem/account-abstraction'
import { generatePrivateKey, privateKeyToAddress } from 'viem/accounts'
import { createPasskey, type Passkey } from './helpers/passkey.ts'
import {
  asEntryPoint,
  buildOperation,
  type Context,
  createWallet,
  ENTRY_POINT_ADDRESS,
  encodeExecute,
  setup,
  signOperation,
  submit,
  type Wallet,
} from './helpers/setup.ts'

const LIMIT = parseEther('0.01')
const DAY = 86400n

// A fresh address with no balance. The key is random and created in memory only.
function freshAddress() {
  return privateKeyToAddress(generatePrivateKey())
}

// A deployed wallet with 1 ETH, which is more than the limit in every test.
async function fundedWallet(): Promise<{ context: Context; passkey: Passkey; wallet: Wallet }> {
  const context = await setup()
  const passkey = createPasskey()
  const wallet = await createWallet(context, passkey, {
    funded: parseEther('1'),
    deployed: true,
  })
  // Move the clock to noon of a UTC day ahead. Otherwise a run that starts just before midnight
  // UTC would cross into the next day in the middle of a test.
  await context.networkHelpers.time.increaseTo(
    (BigInt(await context.networkHelpers.time.latest()) / DAY + 2n) * DAY + DAY / 2n,
  )
  return { context, passkey, wallet }
}

async function balanceOf(context: Context, address: `0x${string}`) {
  return context.publicClient.getBalance({ address })
}

async function spentToday(context: Context, wallet: Wallet) {
  const contract = await context.viem.getContractAt('PasskeyWallet', wallet.address)
  return contract.read.spentToday()
}

// The start of a UTC day at least one full day ahead, so the tests do not depend on the real clock.
async function startOfUtcDayAhead(context: Context): Promise<bigint> {
  const latest = BigInt(await context.networkHelpers.time.latest())
  return (latest / DAY + 2n) * DAY
}

test('allows exactly the limit', async () => {
  const { context, wallet } = await fundedWallet()
  const recipient = freshAddress()

  await asEntryPoint(context, wallet).execute([{ to: recipient, value: LIMIT }])

  assert.equal(await balanceOf(context, recipient), LIMIT)
  assert.equal(await spentToday(context, wallet), LIMIT)
})

test('rejects one wei more', async () => {
  const { context, wallet } = await fundedWallet()
  const recipient = freshAddress()

  await context.viem.assertions.revertWithCustomErrorWithArgs(
    asEntryPoint(context, wallet).execute([{ to: recipient, value: LIMIT + 1n }]),
    context.implementation,
    'DailyLimitExceeded',
    [LIMIT + 1n, LIMIT],
  )
  assert.equal(await balanceOf(context, recipient), 0n)
})

test('adds up transfers during the day', async () => {
  const { context, wallet } = await fundedWallet()
  const first = freshAddress()
  const second = freshAddress()

  await asEntryPoint(context, wallet).execute([{ to: first, value: parseEther('0.006') }])
  await context.viem.assertions.revertWithCustomErrorWithArgs(
    asEntryPoint(context, wallet).execute([{ to: second, value: parseEther('0.005') }]),
    context.implementation,
    'DailyLimitExceeded',
    [parseEther('0.005'), parseEther('0.004')],
  )

  assert.equal(await balanceOf(context, second), 0n)
  assert.equal(await spentToday(context, wallet), parseEther('0.006'))
})

test('adds up several successful transfers', async () => {
  const { context, wallet } = await fundedWallet()
  const first = freshAddress()
  const second = freshAddress()
  const third = freshAddress()

  await asEntryPoint(context, wallet).execute([{ to: first, value: parseEther('0.004') }])
  await asEntryPoint(context, wallet).execute([{ to: second, value: parseEther('0.004') }])
  assert.equal(await spentToday(context, wallet), parseEther('0.008'))

  await context.viem.assertions.revertWithCustomErrorWithArgs(
    asEntryPoint(context, wallet).execute([{ to: third, value: parseEther('0.004') }]),
    context.implementation,
    'DailyLimitExceeded',
    [parseEther('0.004'), parseEther('0.002')],
  )

  assert.equal(await balanceOf(context, third), 0n)
})

test('adds up transfers in one batch', async () => {
  const { context, wallet } = await fundedWallet()
  const first = freshAddress()
  const second = freshAddress()

  await context.viem.assertions.revertWithCustomErrorWithArgs(
    asEntryPoint(context, wallet).execute([
      { to: first, value: parseEther('0.006') },
      { to: second, value: parseEther('0.005') },
    ]),
    context.implementation,
    'DailyLimitExceeded',
    [parseEther('0.011'), LIMIT],
  )

  assert.equal(await balanceOf(context, first), 0n)
  assert.equal(await balanceOf(context, second), 0n)
})

test('counts a nested execute', async () => {
  const { context, wallet } = await fundedWallet()
  const first = freshAddress()
  const nested = freshAddress()

  // The inner execute is a call from the wallet to itself, with 0 ETH at the outer level.
  // Its own 0.006 must count against the 0.004 left after the outer 0.006.
  await context.viem.assertions.revertWithCustomErrorWithArgs(
    asEntryPoint(context, wallet).execute([
      { to: first, value: parseEther('0.006') },
      {
        to: wallet.address,
        value: 0n,
        data: encodeExecute([{ to: nested, value: parseEther('0.006') }]),
      },
    ]),
    context.implementation,
    'DailyLimitExceeded',
    [parseEther('0.006'), parseEther('0.004')],
  )

  assert.equal(await balanceOf(context, first), 0n)
  assert.equal(await balanceOf(context, nested), 0n)
  assert.equal(await spentToday(context, wallet), 0n)
})

test('starts again at midnight UTC', async () => {
  const { context, wallet } = await fundedWallet()
  const midnight = await startOfUtcDayAhead(context)
  const beforeMidnight = freshAddress()
  const afterMidnight = freshAddress()

  await context.networkHelpers.time.setNextBlockTimestamp(midnight - 60n)
  await asEntryPoint(context, wallet).execute([{ to: beforeMidnight, value: LIMIT }])
  await context.networkHelpers.time.setNextBlockTimestamp(midnight)
  await asEntryPoint(context, wallet).execute([{ to: afterMidnight, value: LIMIT }])

  assert.equal(await balanceOf(context, beforeMidnight), LIMIT)
  assert.equal(await balanceOf(context, afterMidnight), LIMIT)
  assert.equal(await spentToday(context, wallet), LIMIT)
})

test('does not reset before midnight', async () => {
  const { context, wallet } = await fundedWallet()
  const midnight = await startOfUtcDayAhead(context)
  const first = freshAddress()
  const second = freshAddress()

  await context.networkHelpers.time.setNextBlockTimestamp(midnight)
  await asEntryPoint(context, wallet).execute([{ to: first, value: LIMIT }])
  await context.networkHelpers.time.setNextBlockTimestamp(midnight + DAY - 1n)
  await context.viem.assertions.revertWithCustomErrorWithArgs(
    asEntryPoint(context, wallet).execute([{ to: second, value: 1n }]),
    context.implementation,
    'DailyLimitExceeded',
    [1n, 0n],
  )

  assert.equal(await balanceOf(context, second), 0n)
})

test('does not count a transfer that failed', async () => {
  const { context, wallet } = await fundedWallet()

  // The factory has no receive function, so it refuses ETH and the call fails.
  await context.viem.assertions.revertWithCustomError(
    asEntryPoint(context, wallet).execute([
      { to: context.factory.address, value: parseEther('0.005') },
    ]),
    context.implementation,
    'FailedCall',
  )

  assert.equal(await spentToday(context, wallet), 0n)
})

test('allows calls without ETH when the limit is used up', async () => {
  const { context, wallet } = await fundedWallet()
  const recipient = freshAddress()
  const other = freshAddress()

  await asEntryPoint(context, wallet).execute([{ to: recipient, value: LIMIT }])
  await asEntryPoint(context, wallet).execute([{ to: other, value: 0n }])

  assert.equal(await balanceOf(context, recipient), LIMIT)
  assert.equal(await spentToday(context, wallet), LIMIT)
})

test('an over-limit operation uses its nonce but sends nothing', async () => {
  const { context, passkey, wallet } = await fundedWallet()
  const recipient = freshAddress()
  const operation: UserOperation = buildOperation(context, wallet, {
    nonce: 0n,
    callData: encodeExecute([{ to: recipient, value: parseEther('0.02') }]),
  })

  const result = await submit(context, signOperation(passkey, operation))

  assert.equal(result.success, false)
  assert.equal(await balanceOf(context, recipient), 0n)
  const nonce = await context.publicClient.readContract({
    address: ENTRY_POINT_ADDRESS,
    abi: entryPoint09Abi,
    functionName: 'getNonce',
    args: [wallet.address, 0n],
  })
  assert.equal(nonce, 1n)

  // submit() sends one transaction, so the newest block is the one that held this operation.
  // The EntryPoint records why the operation failed in UserOperationRevertReason.
  const blockNumber = await context.publicClient.getBlockNumber()
  const reasons = await context.publicClient.getContractEvents({
    address: ENTRY_POINT_ADDRESS,
    abi: entryPoint09Abi,
    eventName: 'UserOperationRevertReason',
    fromBlock: blockNumber,
    toBlock: blockNumber,
  })
  assert.equal(reasons.length, 1)
  const revertReason = reasons[0]?.args.revertReason
  assert.ok(revertReason)
  const reason = decodeErrorResult({
    abi: context.implementation.abi,
    data: revertReason,
  })
  assert.equal(reason.errorName, 'DailyLimitExceeded')
  assert.deepEqual(reason.args, [parseEther('0.02'), LIMIT])
})
