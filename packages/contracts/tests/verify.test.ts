import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buildOperation,
  encodeWebAuthnSignature,
  getOperationHash,
  P256_HALF_N,
  P256_N,
  verifyOperationSignature,
  type WebAuthnResult,
} from '@passkey-wallet/shared'
import { P256, WebAuthnP256 } from 'ox'
import { type Address, encodeAbiParameters, type Hex, pad, parseEther, toHex } from 'viem'
import type { UserOperation } from 'viem/account-abstraction'
import { generatePrivateKey, privateKeyToAddress } from 'viem/accounts'
import { type Context, createWallet, expectFailedOp, setup, submit } from './helpers/setup.ts'

// A passkey with a random key that exists only in memory. sign() is the normal flag 5 signature.
type Key = { privateKey: Hex; x: Hex; y: Hex; sign(challenge: Hex): Hex }

function newKey(): Key {
  const privateKey = P256.randomPrivateKey()
  const publicKey = P256.getPublicKey({ privateKey })
  return {
    privateKey,
    x: pad(toHex(publicKey.x), { size: 32 }),
    y: pad(toHex(publicKey.y), { size: 32 }),
    sign: (challenge) => encodeWebAuthnSignature(signResult(privateKey, challenge, 5)),
  }
}

// Signs the challenge with the given flag. Flag 5 is user present and verified, as a browser gives.
function signResult(privateKey: Hex, challenge: Hex, flag: number): WebAuthnResult {
  const { metadata, payload } = WebAuthnP256.getSignPayload({
    challenge,
    origin: 'http://localhost',
    rpId: 'localhost',
    flag,
  })
  const { r, s } = P256.sign({ payload, privateKey, hash: true })
  return { metadata, signature: { r, s } }
}

// Encodes the fields exactly as given, with no conversion of s. A high s is the case we test here.
function encodeWithoutConversion(result: WebAuthnResult, s: bigint): Hex {
  const { challengeIndex, typeIndex } = result.metadata
  assert.ok(challengeIndex !== undefined && typeIndex !== undefined)
  return encodeAbiParameters(
    [
      { type: 'bytes32' },
      { type: 'bytes32' },
      { type: 'uint256' },
      { type: 'uint256' },
      { type: 'bytes' },
      { type: 'string' },
    ],
    [
      pad(toHex(result.signature.r), { size: 32 }),
      pad(toHex(s), { size: 32 }),
      BigInt(challengeIndex),
      BigInt(typeIndex),
      result.metadata.authenticatorData,
      result.metadata.clientDataJSON,
    ],
  )
}

const GAS_AND_FEES = {
  gas: { callGasLimit: 300000n, verificationGasLimit: 1000000n, preVerificationGas: 100000n },
  fees: { maxFeePerGas: 2_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n },
}

// Asks the real EntryPoint. Resolves true when it accepts, false when it rejects with AA24.
// Any other failure is an error of the test, so it is thrown.
async function entryPointAccepts(context: Context, operation: UserOperation): Promise<boolean> {
  const attempt = await submit(context, operation).then(
    (outcome) => ({ outcome }),
    (error: unknown) => ({ error }),
  )
  if ('error' in attempt) {
    await expectFailedOp(context, Promise.reject(attempt.error), 'AA24 signature error')
    return false
  }
  assert.equal(attempt.outcome.success, true)
  return true
}

// Each case: a wallet with a passkey, one operation signed as the case says, and the expected answer.
// The two checks must agree, and the expected answer makes sure each case covers both outcomes.
const cases: {
  name: string
  expected: boolean
  sign: (own: Key, other: Key, operation: UserOperation<'0.9'>) => UserOperation<'0.9'>
}[] = [
  {
    name: 'a correct signature',
    expected: true,
    sign: (own, _other, operation) => {
      const result = signResult(own.privateKey, getOperationHash(operation), 5)
      return { ...operation, signature: encodeWebAuthnSignature(result) }
    },
  },
  {
    name: 'a signature by another key',
    expected: false,
    sign: (_own, other, operation) => {
      const result = signResult(other.privateKey, getOperationHash(operation), 5)
      return { ...operation, signature: encodeWebAuthnSignature(result) }
    },
  },
  {
    name: 'user verification off (flag 1)',
    expected: false,
    sign: (own, _other, operation) => {
      const result = signResult(own.privateKey, getOperationHash(operation), 1)
      return { ...operation, signature: encodeWebAuthnSignature(result) }
    },
  },
  {
    name: 'BS without BE (flag 0x15)',
    expected: false,
    sign: (own, _other, operation) => {
      const result = signResult(own.privateKey, getOperationHash(operation), 0x15)
      return { ...operation, signature: encodeWebAuthnSignature(result) }
    },
  },
  {
    name: 'BE and BS together (flag 0x1d)',
    expected: true,
    sign: (own, _other, operation) => {
      const result = signResult(own.privateKey, getOperationHash(operation), 0x1d)
      return { ...operation, signature: encodeWebAuthnSignature(result) }
    },
  },
  {
    name: 'a high s',
    expected: false,
    sign: (own, _other, operation) => {
      const result = signResult(own.privateKey, getOperationHash(operation), 5)
      const highS = P256_N - result.signature.s
      assert.ok(highS > P256_HALF_N)
      return { ...operation, signature: encodeWithoutConversion(result, highS) }
    },
  },
]

for (const testCase of cases) {
  test(`verifyOperationSignature agrees with the EntryPoint for ${testCase.name}`, async () => {
    const context = await setup()
    const own = newKey()
    const other = newKey()
    const wallet = await createWallet(context, own, { funded: parseEther('1'), deployed: true })
    const recipient: Address = privateKeyToAddress(generatePrivateKey())
    const unsigned = buildOperation({
      sender: wallet.address,
      nonce: 0n,
      to: recipient,
      value: parseEther('0.01'),
      ...GAS_AND_FEES,
    })
    const signed = testCase.sign(own, other, unsigned)

    const local = verifyOperationSignature(signed, { x: own.x, y: own.y })
    const onChain = await entryPointAccepts(context, signed)

    assert.equal(local, onChain)
    assert.equal(onChain, testCase.expected)
  })
}
