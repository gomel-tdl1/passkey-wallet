import { encodeAbiParameters, type Hex, pad, toHex } from 'viem'

// The order of the P256 curve (secp256r1).
export const P256_N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n
// OpenZeppelin accepts s only up to this value, so a larger s is replaced by P256_N - s.
export const P256_HALF_N = P256_N / 2n

export function toLowS(s: bigint): bigint {
  return s <= P256_HALF_N ? s : P256_N - s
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

// r and s must be non-zero scalars below the curve order. Anything else is not a valid signature.
function isScalar(value: bigint): boolean {
  return value > 0n && value < P256_N
}

export function encodeWebAuthnSignature(result: WebAuthnResult): Hex {
  const { metadata, signature } = result
  const { challengeIndex, typeIndex } = metadata
  if (challengeIndex === undefined || typeIndex === undefined) {
    throw new Error('The WebAuthn result has no challenge or type index')
  }
  if (!isScalar(signature.r) || !isScalar(signature.s)) {
    throw new Error('The signature r or s is out of range')
  }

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
      pad(toHex(signature.r), { size: 32 }),
      pad(toHex(toLowS(signature.s)), { size: 32 }),
      BigInt(challengeIndex),
      BigInt(typeIndex),
      metadata.authenticatorData,
      metadata.clientDataJSON,
    ],
  )
}
