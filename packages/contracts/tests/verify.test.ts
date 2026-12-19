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
import {
  encodeWebAuthnSignatureFields,
  newPasskey,
  signChallenge,
  TEST_GAS_AND_FEES,
  type TestPasskey,
  webAuthnSignatureFields,
} from '@passkey-wallet/shared/testing'
import { type Hex, parseEther } from 'viem'
import type { UserOperation } from 'viem/account-abstraction'
import {
  type Context,
  createWallet,
  expectFailedOp,
  freshAddress,
  setup,
  submit,
} from './helpers/setup.ts'

// Encodes the fields exactly as given, with no conversion of s. A high s is the case we test here.
function encodeWithoutConversion(result: WebAuthnResult, s: bigint): Hex {
  const { challengeIndex, typeIndex } = result.metadata
  assert.ok(challengeIndex !== undefined && typeIndex !== undefined)
  return encodeWebAuthnSignatureFields({ ...webAuthnSignatureFields(result), s })
}

// The operation signed by the key with the given authenticator flags, encoded as the app encodes it.
function signedWith(key: TestPasskey, operation: UserOperation<'0.9'>, flag: number) {
  const result = signChallenge(key.privateKey, getOperationHash(operation), flag)
  return { ...operation, signature: encodeWebAuthnSignature(result) }
}

// Asks the real EntryPoint. Resolves true when it accepts, false when it rejects with AA24.
// Any other failure is an error of the test, so it is thrown.
async function entryPointAccepts(
  context: Context,
  operation: UserOperation<'0.9'>,
): Promise<boolean> {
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
  sign: (
    own: TestPasskey,
    other: TestPasskey,
    operation: UserOperation<'0.9'>,
  ) => UserOperation<'0.9'>
}[] = [
  {
    name: 'a correct signature',
    expected: true,
    sign: (own, _other, operation) => signedWith(own, operation, 5),
  },
  {
    name: 'a signature by another key',
    expected: false,
    sign: (_own, other, operation) => signedWith(other, operation, 5),
  },
  {
    name: 'user verification off (flag 1)',
    expected: false,
    sign: (own, _other, operation) => signedWith(own, operation, 1),
  },
  {
    name: 'BS without BE (flag 0x15)',
    expected: false,
    sign: (own, _other, operation) => signedWith(own, operation, 0x15),
  },
  {
    name: 'BE and BS together (flag 0x1d)',
    expected: true,
    sign: (own, _other, operation) => signedWith(own, operation, 0x1d),
  },
  {
    name: 'a high s',
    expected: false,
    sign: (own, _other, operation) => {
      const result = signChallenge(own.privateKey, getOperationHash(operation))
      const highS = P256_N - result.signature.s
      assert.ok(highS > P256_HALF_N)
      return { ...operation, signature: encodeWithoutConversion(result, highS) }
    },
  },
]

for (const testCase of cases) {
  test(`verifyOperationSignature agrees with the EntryPoint for ${testCase.name}`, async () => {
    const context = await setup()
    const own = newPasskey()
    const other = newPasskey()
    const wallet = await createWallet(context, own, { funded: parseEther('1'), deployed: true })
    const recipient = freshAddress()
    const unsigned = buildOperation({
      sender: wallet.address,
      nonce: 0n,
      to: recipient,
      value: parseEther('0.01'),
      ...TEST_GAS_AND_FEES,
    })
    const signed = testCase.sign(own, other, unsigned)

    const local = verifyOperationSignature(signed, { x: own.x, y: own.y })
    const onChain = await entryPointAccepts(context, signed)

    assert.equal(local, onChain)
    assert.equal(onChain, testCase.expected)
  })
}
