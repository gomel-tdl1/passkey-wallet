import assert from 'node:assert/strict'
import { test } from 'node:test'
import { decodeAbiParameters, parseEther } from 'viem'
import { generatePrivateKey, privateKeyToAddress } from 'viem/accounts'
import { createPasskey } from './helpers/passkey.ts'
import {
  buildOperation,
  type Context,
  createWallet,
  encodeExecute,
  expectFailedOp,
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

  // Not deployed yet: viem returns undefined, not '0x', for an address with no code.
  assert.equal(await context.publicClient.getCode({ address: wallet.address }), undefined)

  const result = await submit(context, signOperation(passkey, operation))

  assert.equal(result.success, true)
  const code = await context.publicClient.getCode({ address: wallet.address })
  assert.ok(code)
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
  const signed = signOperation(passkey, operation, { userVerified: false })

  // Signature layout: r, s, challengeIndex, typeIndex, authenticatorData, clientDataJSON.
  const [, , , , authenticatorData] = decodeAbiParameters(
    [
      { type: 'bytes32' },
      { type: 'bytes32' },
      { type: 'uint256' },
      { type: 'uint256' },
      { type: 'bytes' },
      { type: 'string' },
    ],
    signed.signature,
  )
  // The flag byte is at index 32, after the 32-byte hash of the site name.
  // Bit 0 (1) is user present, bit 2 (4) is user verified. The flag must be 1: present, not verified.
  const flagByte = parseInt(authenticatorData.slice(2 + 32 * 2, 2 + 33 * 2), 16)
  assert.equal(flagByte, 1)

  await expectFailedOp(context, submit(context, signed), 'AA24 signature error')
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

  // The retry must differ only in fee, or the test proves nothing about fees.
  assert.equal(higherFee.maxFeePerGas, original.maxFeePerGas * 2n)
  assert.equal(higherFee.maxPriorityFeePerGas, original.maxPriorityFeePerGas * 2n)
  assert.equal(higherFee.nonce, original.nonce)
  assert.equal(higherFee.callData, original.callData)

  assert.equal((await submit(context, higherFee)).success, true)
  await expectFailedOp(context, submit(context, original), 'AA25 invalid account nonce')
  assert.equal(await balanceOf(context, recipient), PAYMENT)
})

test('rejects the higher fee attempt when the original already went through', async () => {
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

  assert.equal((await submit(context, original)).success, true)
  await expectFailedOp(context, submit(context, higherFee), 'AA25 invalid account nonce')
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

test('rejects a cancellation that comes too late', async () => {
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

  assert.equal((await submit(context, original)).success, true)
  await expectFailedOp(context, submit(context, cancellation), 'AA25 invalid account nonce')
  assert.equal(await balanceOf(context, recipient), PAYMENT)
})

test('does not let others execute', async () => {
  const context = await setup()
  const passkey = createPasskey()
  const wallet = await createWallet(context, passkey, { funded: parseEther('1'), deployed: true })
  const recipient = freshAddress()
  const stranger = (await context.viem.getWalletClients())[1]
  assert.ok(stranger)

  await context.viem.assertions.revertWithCustomError(
    stranger.sendTransaction({ to: wallet.address, data: paymentTo(recipient) }),
    context.implementation,
    'AccountUnauthorized',
  )
  assert.equal(await balanceOf(context, recipient), 0n)
})
