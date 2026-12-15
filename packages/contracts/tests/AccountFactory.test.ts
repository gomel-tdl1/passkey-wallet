import assert from 'node:assert/strict'
import { test } from 'node:test'
import { encodeFunctionData, pad, toHex } from 'viem'
import { createPasskey } from './helpers/passkey.ts'
import { createWallet, setup } from './helpers/setup.ts'

test('deploys the wallet at the predicted address', async () => {
  const context = await setup()
  const passkey = createPasskey()
  const { address, initData } = await createWallet(context, passkey, {
    funded: 0n,
    deployed: false,
  })

  // viem returns undefined, not '0x', for an address with no code. Check that first.
  assert.equal(await context.publicClient.getCode({ address }), undefined)

  const hash = await context.factory.write.cloneAndInitialize([initData])
  await context.publicClient.waitForTransactionReceipt({ hash })

  const code = await context.publicClient.getCode({ address })
  assert.ok(code)

  const wallet = await context.viem.getContractAt('PasskeyWallet', address)
  const [qx, qy] = await wallet.read.signer()
  assert.equal(qx, passkey.x)
  assert.equal(qy, passkey.y)
})

test('gives different passkeys different addresses', async () => {
  const context = await setup()
  const first = await createWallet(context, createPasskey(), { funded: 0n, deployed: false })
  const second = await createWallet(context, createPasskey(), { funded: 0n, deployed: false })

  assert.notEqual(first.address, second.address)
})

test('returns the same wallet when called twice', async () => {
  const context = await setup()
  const passkey = createPasskey()
  const { address, initData } = await createWallet(context, passkey, {
    funded: 0n,
    deployed: true,
  })

  const before = await context.publicClient.getCode({ address })
  assert.ok(before)

  // The second call must not fail, and must return the same wallet.
  const hash = await context.factory.write.cloneAndInitialize([initData])
  await context.publicClient.waitForTransactionReceipt({ hash })
  const predicted = await context.factory.read.predictAddress([initData])
  assert.equal(predicted, address)

  const after = await context.publicClient.getCode({ address })
  assert.equal(after, before)

  const wallet = await context.viem.getContractAt('PasskeyWallet', address)
  const [qx, qy] = await wallet.read.signer()
  assert.equal(qx, passkey.x)
  assert.equal(qy, passkey.y)
})

test('does not let anyone initialize a wallet again', async () => {
  const context = await setup()
  const { address } = await createWallet(context, createPasskey(), {
    funded: 0n,
    deployed: true,
  })
  const other = createPasskey()
  const wallet = await context.viem.getContractAt('PasskeyWallet', address)

  await context.viem.assertions.revertWithCustomError(
    wallet.write.initializeWebAuthn([other.x, other.y]),
    context.implementation,
    'InvalidInitialization',
  )
})

test('refuses an invalid public key', async () => {
  const context = await setup()
  // (1, 2) is not a point on the P-256 curve.
  const initData = encodeFunctionData({
    abi: context.implementation.abi,
    functionName: 'initializeWebAuthn',
    args: [pad(toHex(1n), { size: 32 }), pad(toHex(2n), { size: 32 })],
  })

  await context.viem.assertions.revertWithCustomError(
    context.factory.write.cloneAndInitialize([initData]),
    context.implementation,
    'SignerP256InvalidPublicKey',
  )

  const predicted = await context.factory.read.predictAddress([initData])
  const code = await context.publicClient.getCode({ address: predicted })
  assert.equal(code, undefined)
})

test('locks the shared implementation', async () => {
  const context = await setup()
  const passkey = createPasskey()

  await context.viem.assertions.revertWithCustomError(
    context.implementation.write.initializeWebAuthn([passkey.x, passkey.y]),
    context.implementation,
    'InvalidInitialization',
  )
})
