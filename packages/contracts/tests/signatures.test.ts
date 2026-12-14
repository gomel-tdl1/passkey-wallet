import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseEther } from 'viem'
import { entryPoint09Abi } from 'viem/account-abstraction'
import { generatePrivateKey, privateKeyToAddress } from 'viem/accounts'
import { createPasskey } from './helpers/passkey.ts'
import {
  buildOperation,
  type Context,
  createWallet,
  encodeExecute,
  setup,
  signOperation,
  submit,
} from './helpers/setup.ts'

// A fresh address with no balance. The key is random and created in memory only.
function freshAddress() {
  return privateKeyToAddress(generatePrivateKey())
}

const PAYMENT = parseEther('0.004')

function paymentTo(recipient: `0x${string}`) {
  return encodeExecute([{ to: recipient, value: PAYMENT }])
}

async function balanceOf(context: Context, address: `0x${string}`) {
  return context.publicClient.getBalance({ address })
}

async function expectFailedOp(context: Context, promise: Promise<unknown>, reason: string) {
  await context.viem.assertions.revertWithCustomErrorWithArgs(
    promise,
    { abi: entryPoint09Abi },
    'FailedOp',
    [0n, reason],
  )
}

test('first operation deploys the wallet and sends ETH', async () => {
  const context = await setup()
  const passkey = createPasskey()
  const wallet = await createWallet(context, passkey, {
    funded: parseEther('1'),
    deployed: false,
  })
  const recipient = freshAddress()
  const operation = buildOperation(context, wallet, {
    nonce: 0n,
    callData: paymentTo(recipient),
    deploy: true,
  })

  const result = await submit(context, signOperation(passkey, operation))

  assert.equal(result.success, true)
  const code = await context.publicClient.getCode({ address: wallet.address })
  assert.notEqual(code, '0x')
  assert.equal(await balanceOf(context, recipient), PAYMENT)
})

test('rejects another passkey', async () => {
  const context = await setup()
  const owner = createPasskey()
  const wallet = await createWallet(context, owner, { funded: parseEther('1'), deployed: true })
  const recipient = freshAddress()
  const operation = buildOperation(context, wallet, {
    nonce: 0n,
    callData: paymentTo(recipient),
  })

  await expectFailedOp(
    context,
    submit(context, signOperation(createPasskey(), operation)),
    'AA24 signature error',
  )
  assert.equal(await balanceOf(context, recipient), 0n)
})

test('rejects an operation changed after signing', async () => {
  const context = await setup()
  const passkey = createPasskey()
  const wallet = await createWallet(context, passkey, { funded: parseEther('1'), deployed: true })
  const intended = freshAddress()
  const attacker = freshAddress()
  const signed = signOperation(
    passkey,
    buildOperation(context, wallet, { nonce: 0n, callData: paymentTo(intended) }),
  )
  const changed = { ...signed, callData: paymentTo(attacker) }

  await expectFailedOp(context, submit(context, changed), 'AA24 signature error')
  assert.equal(await balanceOf(context, intended), 0n)
  assert.equal(await balanceOf(context, attacker), 0n)
})

test('rejects a signature without user verification', async () => {
  const context = await setup()
  const passkey = createPasskey()
  const wallet = await createWallet(context, passkey, { funded: parseEther('1'), deployed: true })
  const recipient = freshAddress()
  const operation = buildOperation(context, wallet, {
    nonce: 0n,
    callData: paymentTo(recipient),
  })

  await expectFailedOp(
    context,
    submit(context, signOperation(passkey, operation, { userVerified: false })),
    'AA24 signature error',
  )
  assert.equal(await balanceOf(context, recipient), 0n)
})

test('rejects the same operation sent twice', async () => {
  const context = await setup()
  const passkey = createPasskey()
  const wallet = await createWallet(context, passkey, { funded: parseEther('1'), deployed: true })
  const recipient = freshAddress()
  const signed = signOperation(
    passkey,
    buildOperation(context, wallet, { nonce: 0n, callData: paymentTo(recipient) }),
  )

  assert.equal((await submit(context, signed)).success, true)
  await expectFailedOp(context, submit(context, signed), 'AA25 invalid account nonce')
  assert.equal(await balanceOf(context, recipient), PAYMENT)
})

test('sends once when a transfer is tried again with a higher fee', async () => {
  const context = await setup()
  const passkey = createPasskey()
  const wallet = await createWallet(context, passkey, { funded: parseEther('1'), deployed: true })
  const recipient = freshAddress()
  const callData = paymentTo(recipient)
  const original = signOperation(passkey, buildOperation(context, wallet, { nonce: 0n, callData }))
  const higherFee = signOperation(
    passkey,
    buildOperation(context, wallet, { nonce: 0n, callData, feeMultiplier: 2n }),
  )

  assert.equal((await submit(context, higherFee)).success, true)
  await expectFailedOp(context, submit(context, original), 'AA25 invalid account nonce')
  assert.equal(await balanceOf(context, recipient), PAYMENT)
})

test('cancellation stops the original transfer', async () => {
  const context = await setup()
  const passkey = createPasskey()
  const wallet = await createWallet(context, passkey, { funded: parseEther('1'), deployed: true })
  const recipient = freshAddress()
  const original = signOperation(
    passkey,
    buildOperation(context, wallet, { nonce: 0n, callData: paymentTo(recipient) }),
  )
  const cancellation = signOperation(
    passkey,
    buildOperation(context, wallet, { nonce: 0n, callData: '0x', feeMultiplier: 2n }),
  )

  assert.equal((await submit(context, cancellation)).success, true)
  await expectFailedOp(context, submit(context, original), 'AA25 invalid account nonce')
  assert.equal(await balanceOf(context, recipient), 0n)
})

test('does not let others execute', async () => {
  const context = await setup()
  const passkey = createPasskey()
  const wallet = await createWallet(context, passkey, { funded: parseEther('1'), deployed: true })
  const recipient = freshAddress()
  const [, stranger] = await context.viem.getWalletClients()

  await context.viem.assertions.revertWithCustomError(
    stranger.sendTransaction({ to: wallet.address, data: paymentTo(recipient) }),
    context.implementation,
    'AccountUnauthorized',
  )
  assert.equal(await balanceOf(context, recipient), 0n)
})
