import { P256, WebAuthnP256 } from 'ox'
import { decodeAbiParameters, pad, toHex } from 'viem'
import { describe, expect, it } from 'vitest'
import {
  encodeWebAuthnSignature,
  P256_HALF_N,
  P256_N,
  toLowS,
  type WebAuthnResult,
} from '../src/signature.ts'

describe('toLowS', () => {
  it('keeps s at or below half the curve order', () => {
    expect(toLowS(P256_HALF_N)).toBe(P256_HALF_N)
    expect(toLowS(5n)).toBe(5n)
  })

  it('turns a high s into its low partner', () => {
    expect(toLowS(P256_HALF_N + 1n)).toBe(P256_HALF_N)
    expect(toLowS(P256_N - 5n)).toBe(5n)
  })
})

describe('encodeWebAuthnSignature', () => {
  const challenge = pad('0x1234', { size: 32 })

  function signWithRandomKey() {
    const privateKey = P256.randomPrivateKey()
    const publicKey = P256.getPublicKey({ privateKey })
    const { metadata, payload } = WebAuthnP256.getSignPayload({
      challenge,
      origin: 'http://localhost',
      rpId: 'localhost',
      flag: 5,
    })
    const { r, s } = P256.sign({ payload, privateKey, hash: true })
    return { metadata, publicKey, r, s }
  }

  it('encodes a high s as the low s that the wallet accepts', () => {
    const { metadata, publicKey, r, s } = signWithRandomKey()
    const highS = P256_N - s
    expect(highS > P256_HALF_N).toBe(true)

    const result: WebAuthnResult = { metadata, signature: { r, s: highS } }
    const [decodedR, decodedS, challengeIndex, typeIndex, authenticatorData, clientDataJSON] =
      decodeAbiParameters(
        [
          { type: 'bytes32' },
          { type: 'bytes32' },
          { type: 'uint256' },
          { type: 'uint256' },
          { type: 'bytes' },
          { type: 'string' },
        ],
        encodeWebAuthnSignature(result),
      )

    expect(decodedR).toBe(pad(toHex(r), { size: 32 }))
    expect(decodedS).toBe(pad(toHex(s), { size: 32 }))
    expect(challengeIndex).toBe(BigInt(metadata.challengeIndex ?? -1))
    expect(typeIndex).toBe(BigInt(metadata.typeIndex ?? -1))
    expect(authenticatorData).toBe(metadata.authenticatorData)
    expect(clientDataJSON).toBe(metadata.clientDataJSON)

    expect(
      WebAuthnP256.verify({
        challenge,
        metadata,
        publicKey,
        signature: { r, s: BigInt(decodedS) },
      }),
    ).toBe(true)
  })

  it('throws when the challenge index is missing', () => {
    const { metadata, r, s } = signWithRandomKey()
    const result: WebAuthnResult = {
      metadata: { ...metadata, challengeIndex: undefined },
      signature: { r, s },
    }

    expect(() => encodeWebAuthnSignature(result)).toThrow(
      'The WebAuthn result has no challenge or type index',
    )
  })
})
