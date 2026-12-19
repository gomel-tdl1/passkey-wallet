import { pad } from 'viem'
import type { UserOperation } from 'viem/account-abstraction'
import { describe, expect, it } from 'vitest'
import { buildOperation, getOperationHash, type OperationInput } from '../src/operation.ts'
import {
  encodeWebAuthnSignature,
  encodeWebAuthnSignatureFields,
  P256_HALF_N,
  P256_N,
  toLowS,
  type WebAuthnResult,
  webAuthnSignatureFields,
} from '../src/signature.ts'
import {
  decodeWebAuthnSignature,
  verifyChallengeSignature,
  verifyOperationSignature,
} from '../src/verify.ts'
import {
  newPasskey,
  signChallenge,
  TEST_GAS_AND_FEES,
  type TestPasskey,
  USER_PRESENT_ONLY,
} from './helpers/testing.ts'

const sender = '0x00000000000000000000000000000000000000aa'
const recipient = '0x00000000000000000000000000000000000000bb'

const input: OperationInput = {
  sender,
  nonce: 0n,
  to: recipient,
  value: 10n ** 16n,
  ...TEST_GAS_AND_FEES,
}

// Signs the operation hash the way a browser passkey does, with the given authenticator flags.
function signResult(
  key: TestPasskey,
  operation: UserOperation<'0.9'>,
  flag?: number,
): WebAuthnResult {
  return signChallenge(key.privateKey, getOperationHash(operation), flag)
}

function signed(
  key: TestPasskey,
  operation: UserOperation<'0.9'>,
  flag?: number,
): UserOperation<'0.9'> {
  return { ...operation, signature: encodeWebAuthnSignature(signResult(key, operation, flag)) }
}

describe('verifyOperationSignature', () => {
  it('accepts a correct signature by the stored key', () => {
    const key = newPasskey()
    const operation = signed(key, buildOperation(input))

    expect(verifyOperationSignature(operation, { x: key.x, y: key.y })).toBe(true)
  })

  it('refuses a signature made by another key', () => {
    const stored = newPasskey()
    const other = newPasskey()
    const operation = signed(other, buildOperation(input))

    expect(verifyOperationSignature(operation, { x: stored.x, y: stored.y })).toBe(false)
  })

  it('refuses an operation that was changed after it was signed', () => {
    const key = newPasskey()
    const operation = signed(key, buildOperation(input))
    const changed = buildOperation({ ...input, to: '0x00000000000000000000000000000000000000cc' })

    expect(
      verifyOperationSignature(
        { ...changed, signature: operation.signature },
        { x: key.x, y: key.y },
      ),
    ).toBe(false)
  })

  it('refuses a signature without user verification (flag 1)', () => {
    const key = newPasskey()
    const operation = signed(key, buildOperation(input), 1)

    expect(verifyOperationSignature(operation, { x: key.x, y: key.y })).toBe(false)
  })

  it('refuses BS without BE (flag 0x15) and accepts BE with BS (flag 0x1d)', () => {
    const key = newPasskey()
    const publicKey = { x: key.x, y: key.y }
    const base = buildOperation(input)

    expect(verifyOperationSignature(signed(key, base, 0x15), publicKey)).toBe(false)
    expect(verifyOperationSignature(signed(key, base, 0x1d), publicKey)).toBe(true)
  })

  it('refuses a high s, which the contract rejects', () => {
    const key = newPasskey()
    const operation = buildOperation(input)
    const result = signResult(key, operation)
    const highS = P256_N - result.signature.s
    expect(highS > P256_HALF_N).toBe(true)

    const highOperation = {
      ...operation,
      signature: encodeWebAuthnSignatureFields({ ...webAuthnSignatureFields(result), s: highS }),
    }

    expect(verifyOperationSignature(highOperation, { x: key.x, y: key.y })).toBe(false)
  })

  it('refuses r = 0', () => {
    const key = newPasskey()
    const operation = buildOperation(input)
    const result = signResult(key, operation)

    const zeroR = {
      ...operation,
      signature: encodeWebAuthnSignatureFields({ ...webAuthnSignatureFields(result), r: 0n }),
    }

    expect(verifyOperationSignature(zeroR, { x: key.x, y: key.y })).toBe(false)
  })

  it('refuses a garbage signature and a valid signature with extra trailing bytes', () => {
    const key = newPasskey()
    const operation = signed(key, buildOperation(input))
    const publicKey = { x: key.x, y: key.y }

    expect(verifyOperationSignature({ ...operation, signature: '0x1234' }, publicKey)).toBe(false)
    expect(
      verifyOperationSignature({ ...operation, signature: `${operation.signature}00` }, publicKey),
    ).toBe(false)
  })

  it('refuses a challenge index that does not point at the challenge', () => {
    const key = newPasskey()
    const operation = buildOperation(input)
    const result = signResult(key, operation)
    const wrongIndex = {
      ...operation,
      signature: encodeWebAuthnSignatureFields({
        ...webAuthnSignatureFields(result),
        challengeIndex: 0n,
      }),
    }

    expect(verifyOperationSignature(wrongIndex, { x: key.x, y: key.y })).toBe(false)
  })

  it('refuses a type index that does not point at webauthn.get', () => {
    const key = newPasskey()
    const operation = buildOperation(input)
    const result = signResult(key, operation)
    const wrongIndex = {
      ...operation,
      signature: encodeWebAuthnSignatureFields({
        ...webAuthnSignatureFields(result),
        typeIndex: 0n,
      }),
    }

    expect(verifyOperationSignature(wrongIndex, { x: key.x, y: key.y })).toBe(false)
  })

  it('never throws, even for a public key that is not on the curve', () => {
    const key = newPasskey()
    const operation = signed(key, buildOperation(input))

    const offCurve = { x: pad('0x11', { size: 32 }), y: pad('0x22', { size: 32 }) }

    expect(verifyOperationSignature(operation, offCurve)).toBe(false)
  })
})

describe('decodeWebAuthnSignature', () => {
  it('reads back what encodeWebAuthnSignature wrote', () => {
    const key = newPasskey()
    const result = signResult(key, buildOperation(input))
    const decoded = decodeWebAuthnSignature(encodeWebAuthnSignature(result))

    expect(decoded).toEqual({
      r: result.signature.r,
      s: toLowS(result.signature.s),
      challengeIndex: BigInt(result.metadata.challengeIndex ?? -1),
      typeIndex: BigInt(result.metadata.typeIndex ?? -1),
      authenticatorData: result.metadata.authenticatorData,
      clientDataJSON: result.metadata.clientDataJSON,
    })
  })

  it('returns undefined for bytes that do not decode', () => {
    expect(decodeWebAuthnSignature('0x1234')).toBeUndefined()
  })
})

describe('verifyChallengeSignature', () => {
  const challenge = pad('0x2a', { size: 32 })

  // The signature as the page gets it: encoded with the low-s rule, then decoded as the wallet reads it.
  function fieldsSignedBy(key: TestPasskey, flag?: number, signedChallenge = challenge) {
    const result = signChallenge(key.privateKey, signedChallenge, flag)
    const fields = decodeWebAuthnSignature(encodeWebAuthnSignature(result))
    if (!fields) throw new Error('The test signature does not decode')
    return fields
  }

  it('accepts a correct signature of the challenge by the stored key', () => {
    const key = newPasskey()
    const fields = fieldsSignedBy(key)

    expect(verifyChallengeSignature(challenge, fields, { x: key.x, y: key.y })).toBe(true)
  })

  it('refuses a signature made by another key', () => {
    const stored = newPasskey()
    const fields = fieldsSignedBy(newPasskey())

    expect(verifyChallengeSignature(challenge, fields, { x: stored.x, y: stored.y })).toBe(false)
  })

  it('refuses a signature of a different challenge', () => {
    const key = newPasskey()
    const fields = fieldsSignedBy(key, undefined, pad('0x2b', { size: 32 }))

    expect(verifyChallengeSignature(challenge, fields, { x: key.x, y: key.y })).toBe(false)
  })

  it('refuses a signature without user verification', () => {
    const key = newPasskey()
    const fields = fieldsSignedBy(key, USER_PRESENT_ONLY)

    expect(verifyChallengeSignature(challenge, fields, { x: key.x, y: key.y })).toBe(false)
  })
})
