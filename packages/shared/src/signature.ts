import { encodeAbiParameters, type Hex, pad, toHex } from 'viem'
import { BYTES32_SIZE } from './hex.ts'

// The order of the P256 curve (secp256r1).
export const P256_N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n
// OpenZeppelin accepts s only up to this value, so a larger s is replaced by P256_N - s.
export const P256_HALF_N = P256_N / 2n

export function toLowS(s: bigint): bigint {
  return s <= P256_HALF_N ? s : P256_N - s
}

// r and s must be non-zero scalars below the curve order. Anything else is not a valid signature.
export function isP256Scalar(value: bigint): boolean {
  return value > 0n && value < P256_N
}

// What ox's WebAuthnP256.sign and getSignPayload return.
export type WebAuthnResult = {
  metadata: {
    authenticatorData: Hex
    clientDataJSON: string
    challengeIndex?: number
    typeIndex?: number
  }
  signature: { r: bigint; s: bigint }
}

// The six fields of the wallet's signature (OpenZeppelin's WebAuthnAuth), in their order.
export type WebAuthnSignatureFields = {
  r: bigint
  s: bigint
  challengeIndex: bigint
  typeIndex: bigint
  authenticatorData: Hex
  clientDataJSON: string
}

// The ABI layout of those fields. The encoder and the decoder both use it, so they cannot drift.
export const WEBAUTHN_SIGNATURE_PARAMETERS = [
  { type: 'bytes32' },
  { type: 'bytes32' },
  { type: 'uint256' },
  { type: 'uint256' },
  { type: 'bytes' },
  { type: 'string' },
] as const

// The fields of a WebAuthn result, with s as given. Throws when the client data indexes are missing,
// because the wallet cannot find the challenge without them.
export function webAuthnSignatureFields(result: WebAuthnResult): WebAuthnSignatureFields {
  const { metadata, signature } = result
  const { challengeIndex, typeIndex } = metadata
  if (challengeIndex === undefined || typeIndex === undefined) {
    throw new Error('The WebAuthn result has no challenge or type index')
  }
  return {
    r: signature.r,
    s: signature.s,
    challengeIndex: BigInt(challengeIndex),
    typeIndex: BigInt(typeIndex),
    authenticatorData: metadata.authenticatorData,
    clientDataJSON: metadata.clientDataJSON,
  }
}

// Encodes the fields exactly as given: no range check and no conversion of s. Use
// encodeWebAuthnSignature for a signature the wallet should accept.
export function encodeWebAuthnSignatureFields(fields: WebAuthnSignatureFields): Hex {
  return encodeAbiParameters(WEBAUTHN_SIGNATURE_PARAMETERS, [
    pad(toHex(fields.r), { size: BYTES32_SIZE }),
    pad(toHex(fields.s), { size: BYTES32_SIZE }),
    fields.challengeIndex,
    fields.typeIndex,
    fields.authenticatorData,
    fields.clientDataJSON,
  ])
}

export function encodeWebAuthnSignature(result: WebAuthnResult): Hex {
  const fields = webAuthnSignatureFields(result)
  if (!isP256Scalar(fields.r) || !isP256Scalar(fields.s)) {
    throw new Error('The signature r or s is out of range')
  }
  return encodeWebAuthnSignatureFields({ ...fields, s: toLowS(fields.s) })
}
