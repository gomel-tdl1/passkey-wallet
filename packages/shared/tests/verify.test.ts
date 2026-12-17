import { P256, WebAuthnP256 } from 'ox'
import { encodeAbiParameters, type Hex, pad, toHex } from 'viem'
import type { UserOperation } from 'viem/account-abstraction'
import { describe, expect, it } from 'vitest'
import { buildOperation, getOperationHash, type OperationInput } from '../src/operation.ts'
import {
  encodeWebAuthnSignature,
  P256_HALF_N,
  P256_N,
  toLowS,
  type WebAuthnResult,
} from '../src/signature.ts'
import { decodeWebAuthnSignature, verifyOperationSignature } from '../src/verify.ts'

const sender = '0x00000000000000000000000000000000000000aa'
const recipient = '0x00000000000000000000000000000000000000bb'

const input: OperationInput = {
  sender,
  nonce: 0n,
  to: recipient,
  value: 10n ** 16n,
  gas: { callGasLimit: 300000n, verificationGasLimit: 1000000n, preVerificationGas: 100000n },
  fees: { maxFeePerGas: 2_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n },
}

type Key = { privateKey: Hex; x: Hex; y: Hex }

function newKey(): Key {
  const privateKey = P256.randomPrivateKey()
  const { x, y } = P256.getPublicKey({ privateKey })
  return { privateKey, x: pad(toHex(x), { size: 32 }), y: pad(toHex(y), { size: 32 }) }
}

// Signs the operation hash the way a browser passkey does. flag 5 is user present and verified.
function signResult(key: Key, operation: UserOperation<'0.9'>, flag = 5): WebAuthnResult {
  const { metadata, payload } = WebAuthnP256.getSignPayload({
    challenge: getOperationHash(operation),
    origin: 'http://localhost',
    rpId: 'localhost',
    flag,
  })
  const { r, s } = P256.sign({ payload, privateKey: key.privateKey, hash: true })
  return { metadata, signature: { r, s } }
}

function signed(key: Key, operation: UserOperation<'0.9'>, flag = 5): UserOperation<'0.9'> {
  return { ...operation, signature: encodeWebAuthnSignature(signResult(key, operation, flag)) }
}

// Encodes the six fields exactly as given, with no conversion of s. Used to build bad signatures.
function encodeRaw(fields: {
  r: bigint
  s: bigint
  challengeIndex: bigint
  typeIndex: bigint
  authenticatorData: Hex
  clientDataJSON: string
}): Hex {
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
      pad(toHex(fields.r), { size: 32 }),
      pad(toHex(fields.s), { size: 32 }),
      fields.challengeIndex,
      fields.typeIndex,
      fields.authenticatorData,
      fields.clientDataJSON,
    ],
  )
}

function rawFields(result: WebAuthnResult) {
  const { challengeIndex, typeIndex } = result.metadata
  if (challengeIndex === undefined || typeIndex === undefined) throw new Error('no indexes')
  return {
    r: result.signature.r,
    s: result.signature.s,
    challengeIndex: BigInt(challengeIndex),
    typeIndex: BigInt(typeIndex),
    authenticatorData: result.metadata.authenticatorData,
    clientDataJSON: result.metadata.clientDataJSON,
  }
}

describe('verifyOperationSignature', () => {
  it('accepts a correct signature by the stored key', () => {
    const key = newKey()
    const operation = signed(key, buildOperation(input))

    expect(verifyOperationSignature(operation, { x: key.x, y: key.y })).toBe(true)
  })

  it('refuses a signature made by another key', () => {
    const stored = newKey()
    const other = newKey()
    const operation = signed(other, buildOperation(input))

    expect(verifyOperationSignature(operation, { x: stored.x, y: stored.y })).toBe(false)
  })

  it('refuses an operation that was changed after it was signed', () => {
    const key = newKey()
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
    const key = newKey()
    const operation = signed(key, buildOperation(input), 1)

    expect(verifyOperationSignature(operation, { x: key.x, y: key.y })).toBe(false)
  })

  it('refuses BS without BE (flag 0x15) and accepts BE with BS (flag 0x1d)', () => {
    const key = newKey()
    const publicKey = { x: key.x, y: key.y }
    const base = buildOperation(input)

    expect(verifyOperationSignature(signed(key, base, 0x15), publicKey)).toBe(false)
    expect(verifyOperationSignature(signed(key, base, 0x1d), publicKey)).toBe(true)
  })

  it('refuses a high s, which the contract rejects', () => {
    const key = newKey()
    const operation = buildOperation(input)
    const result = signResult(key, operation)
    const highS = P256_N - result.signature.s
    expect(highS > P256_HALF_N).toBe(true)

    const highOperation = {
      ...operation,
      signature: encodeRaw({ ...rawFields(result), s: highS }),
    }

    expect(verifyOperationSignature(highOperation, { x: key.x, y: key.y })).toBe(false)
  })

  it('refuses r = 0', () => {
    const key = newKey()
    const operation = buildOperation(input)
    const result = signResult(key, operation)

    const zeroR = { ...operation, signature: encodeRaw({ ...rawFields(result), r: 0n }) }

    expect(verifyOperationSignature(zeroR, { x: key.x, y: key.y })).toBe(false)
  })

  it('refuses a garbage signature and a valid signature with extra trailing bytes', () => {
    const key = newKey()
    const operation = signed(key, buildOperation(input))
    const publicKey = { x: key.x, y: key.y }

    expect(verifyOperationSignature({ ...operation, signature: '0x1234' }, publicKey)).toBe(false)
    expect(
      verifyOperationSignature({ ...operation, signature: `${operation.signature}00` }, publicKey),
    ).toBe(false)
  })

  it('refuses a challenge index that does not point at the challenge', () => {
    const key = newKey()
    const operation = buildOperation(input)
    const result = signResult(key, operation)
    const wrongIndex = {
      ...operation,
      signature: encodeRaw({ ...rawFields(result), challengeIndex: 0n }),
    }

    expect(verifyOperationSignature(wrongIndex, { x: key.x, y: key.y })).toBe(false)
  })

  it('refuses a type index that does not point at webauthn.get', () => {
    const key = newKey()
    const operation = buildOperation(input)
    const result = signResult(key, operation)
    const wrongIndex = {
      ...operation,
      signature: encodeRaw({ ...rawFields(result), typeIndex: 1n }),
    }

    expect(verifyOperationSignature(wrongIndex, { x: key.x, y: key.y })).toBe(false)
  })

  it('never throws, even for a public key that is not on the curve', () => {
    const key = newKey()
    const operation = signed(key, buildOperation(input))

    const offCurve = { x: pad('0x11', { size: 32 }), y: pad('0x22', { size: 32 }) }

    expect(verifyOperationSignature(operation, offCurve)).toBe(false)
  })
})

describe('decodeWebAuthnSignature', () => {
  it('reads back what encodeWebAuthnSignature wrote', () => {
    const key = newKey()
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
