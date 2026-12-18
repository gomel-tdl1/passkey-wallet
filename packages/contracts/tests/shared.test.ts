import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  accountFactoryAbi,
  buildOperation,
  ENTRY_POINT_ADDRESS,
  encodeInitData,
  encodeWebAuthnSignature,
  entryPointAbi,
  FACTORY_ADDRESS,
  getOperationHash,
  P256_HALF_N,
  P256_N,
  type WebAuthnResult,
} from '@passkey-wallet/shared'
import {
  encodeWebAuthnSignatureFields,
  newPasskey,
  signChallenge,
  TEST_GAS_AND_FEES,
  webAuthnSignatureFields,
} from '@passkey-wallet/shared/testing'
import { type Address, parseEther } from 'viem'
import { toPackedUserOperation, type UserOperation } from 'viem/account-abstraction'
import { createWallet, expectFailedOp, freshAddress, setup, submit } from './helpers/setup.ts'

function transferFrom(sender: Address, to: Address) {
  return buildOperation({
    sender,
    nonce: 0n,
    to,
    value: parseEther('0.01'),
    ...TEST_GAS_AND_FEES,
  })
}

test('getOperationHash equals the local EntryPoint hash', async () => {
  const context = await setup()
  const passkey = newPasskey()
  const wallet = await createWallet(context, passkey, { funded: 0n, deployed: false })
  const operation = transferFrom(wallet.address, freshAddress())

  const entryPointHash = await context.publicClient.readContract({
    address: ENTRY_POINT_ADDRESS,
    abi: entryPointAbi,
    functionName: 'getUserOpHash',
    args: [toPackedUserOperation(operation)],
  })

  assert.equal(getOperationHash(operation), entryPointHash)
})

test('a signature from encodeWebAuthnSignature sends ETH', async () => {
  const context = await setup()
  const passkey = newPasskey()
  const wallet = await createWallet(context, passkey, { funded: parseEther('1'), deployed: true })
  const recipient = freshAddress()
  const operation = transferFrom(wallet.address, recipient)
  const result = signChallenge(passkey.privateKey, getOperationHash(operation))
  const signed: UserOperation<'0.9'> = { ...operation, signature: encodeWebAuthnSignature(result) }

  const outcome = await submit(context, signed)

  assert.equal(outcome.success, true)
  assert.equal(await context.publicClient.getBalance({ address: recipient }), parseEther('0.01'))
})

test('a high s given as input is converted to low s and sends ETH', async () => {
  const context = await setup()
  const passkey = newPasskey()
  const wallet = await createWallet(context, passkey, { funded: parseEther('1'), deployed: true })
  const recipient = freshAddress()
  const operation = transferFrom(wallet.address, recipient)
  const result = signChallenge(passkey.privateKey, getOperationHash(operation))
  const highS = P256_N - result.signature.s
  assert.ok(highS > P256_HALF_N)
  const highResult: WebAuthnResult = {
    metadata: result.metadata,
    signature: { r: result.signature.r, s: highS },
  }
  const signed: UserOperation<'0.9'> = {
    ...operation,
    signature: encodeWebAuthnSignature(highResult),
  }

  const outcome = await submit(context, signed)

  assert.equal(outcome.success, true)
  assert.equal(await context.publicClient.getBalance({ address: recipient }), parseEther('0.01'))
})

test('the EntryPoint rejects the same high s when it is not converted', async () => {
  const context = await setup()
  const passkey = newPasskey()
  const wallet = await createWallet(context, passkey, { funded: parseEther('1'), deployed: true })
  const recipient = freshAddress()
  const operation = transferFrom(wallet.address, recipient)
  const result = signChallenge(passkey.privateKey, getOperationHash(operation))
  const highS = P256_N - result.signature.s
  assert.ok(highS > P256_HALF_N)

  // Same layout as encodeWebAuthnSignature, but with s left high.
  const { challengeIndex, typeIndex } = result.metadata
  assert.ok(challengeIndex !== undefined && typeIndex !== undefined)
  const unconverted = encodeWebAuthnSignatureFields({
    ...webAuthnSignatureFields(result),
    s: highS,
  })
  const signed: UserOperation<'0.9'> = { ...operation, signature: unconverted }

  await expectFailedOp(context, submit(context, signed), 'AA24 signature error')
  assert.equal(await context.publicClient.getBalance({ address: recipient }), 0n)
})

test("a new wallet's first operation deploys it and sends ETH", async () => {
  const context = await setup()
  const { publicClient, bundler, networkHelpers } = context
  // The factory at the Sepolia address runs the same code as the local factory. Its implementation
  // address is an immutable inside that code, so it still points at the local implementation.
  const factoryCode = await publicClient.getCode({ address: context.factory.address })
  assert.ok(factoryCode)
  await networkHelpers.setCode(FACTORY_ADDRESS, factoryCode)

  const passkey = newPasskey()
  const initData = encodeInitData(passkey.x, passkey.y)
  const sender = await publicClient.readContract({
    address: FACTORY_ADDRESS,
    abi: accountFactoryAbi,
    functionName: 'predictAddress',
    args: [initData],
  })
  // viem returns undefined, not '0x', for an address with no code.
  assert.equal(await publicClient.getCode({ address: sender }), undefined)

  const fundHash = await bundler.sendTransaction({ to: sender, value: parseEther('1') })
  await publicClient.waitForTransactionReceipt({ hash: fundHash })

  const recipient = freshAddress()
  const operation = buildOperation({
    sender,
    nonce: 0n,
    to: recipient,
    value: parseEther('0.01'),
    ...TEST_GAS_AND_FEES,
    deploy: { initData },
  })

  const entryPointHash = await publicClient.readContract({
    address: ENTRY_POINT_ADDRESS,
    abi: entryPointAbi,
    functionName: 'getUserOpHash',
    args: [toPackedUserOperation(operation)],
  })
  assert.equal(getOperationHash(operation), entryPointHash)

  const result = signChallenge(passkey.privateKey, getOperationHash(operation))
  const signed: UserOperation<'0.9'> = { ...operation, signature: encodeWebAuthnSignature(result) }

  const outcome = await submit(context, signed)

  assert.equal(outcome.success, true)
  assert.ok(await publicClient.getCode({ address: sender }))
  assert.equal(await publicClient.getBalance({ address: recipient }), parseEther('0.01'))
})
