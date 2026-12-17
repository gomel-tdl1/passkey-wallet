import { Base64, WebAuthnP256 } from 'ox'
import { decodeAbiParameters, encodeAbiParameters, type Hex } from 'viem'
import type { UserOperation } from 'viem/account-abstraction'
import { getOperationHash } from './operation.ts'
import { P256_HALF_N, P256_N } from './signature.ts'

// The layout of the wallet's signature, as encodeWebAuthnSignature writes it.
const SIGNATURE_PARAMETERS = [
  { type: 'bytes32' },
  { type: 'bytes32' },
  { type: 'uint256' },
  { type: 'uint256' },
  { type: 'bytes' },
  { type: 'string' },
] as const

export type DecodedWebAuthnSignature = {
  r: bigint
  s: bigint
  challengeIndex: bigint
  typeIndex: bigint
  authenticatorData: Hex
  clientDataJSON: string
}

// The inverse of encodeWebAuthnSignature. Returns undefined unless the bytes are exactly one
// encoding, with no trailing or odd data. s is read as given, without the conversion to low s.
export function decodeWebAuthnSignature(signature: Hex): DecodedWebAuthnSignature | undefined {
  try {
    const [r, s, challengeIndex, typeIndex, authenticatorData, clientDataJSON] =
      decodeAbiParameters(SIGNATURE_PARAMETERS, signature)
    const again = encodeAbiParameters(SIGNATURE_PARAMETERS, [
      r,
      s,
      challengeIndex,
      typeIndex,
      authenticatorData,
      clientDataJSON,
    ])
    if (again.toLowerCase() !== signature.toLowerCase()) return undefined

    return {
      r: BigInt(r),
      s: BigInt(s),
      challengeIndex,
      typeIndex,
      authenticatorData,
      clientDataJSON,
    }
  } catch {
    return undefined
  }
}

// The field the wallet looks for at typeIndex: "type":"webauthn.get" is 21 bytes.
const TYPE_FIELD = new TextEncoder().encode('"type":"webauthn.get"')

// Authenticator data is at least 37 bytes: a 32-byte rpIdHash, the flags, and a 4-byte counter.
const MIN_AUTHENTICATOR_DATA_BYTES = 37
const FLAG_USER_PRESENT = 0x01
const FLAG_USER_VERIFIED = 0x04
const FLAG_BACKUP_ELIGIBLE = 0x08
const FLAG_BACKED_UP = 0x10

// The flags are the byte after the 32-byte rpIdHash. Undefined if the data is too short.
function flagsOf(authenticatorData: Hex): number | undefined {
  const bytes = (authenticatorData.length - 2) / 2
  if (bytes < MIN_AUTHENTICATOR_DATA_BYTES) return undefined
  return Number.parseInt(authenticatorData.slice(2 + 64, 2 + 66), 16)
}

// True when the bytes at index equal the expected bytes, as the wallet compares them.
function bytesAtEqual(bytes: Uint8Array, index: bigint, expected: Uint8Array): boolean {
  if (index > BigInt(bytes.length)) return false
  const start = Number(index)
  if (start + expected.length > bytes.length) return false
  return expected.every((byte, offset) => bytes[start + offset] === byte)
}

// The wallet reads the challenge and the type at the indexes that the signature gives.
function indexesPointAtChallengeAndType(
  clientDataJSON: string,
  challengeIndex: bigint,
  typeIndex: bigint,
  challenge: Hex,
): boolean {
  const bytes = new TextEncoder().encode(clientDataJSON)
  const encodedChallenge = Base64.fromHex(challenge, { pad: false, url: true })
  const expectedChallenge = new TextEncoder().encode(`"challenge":"${encodedChallenge}"`)
  return (
    bytesAtEqual(bytes, typeIndex, TYPE_FIELD) &&
    bytesAtEqual(bytes, challengeIndex, expectedChallenge)
  )
}

function isScalar(value: bigint): boolean {
  return value > 0n && value < P256_N
}

// True only when the wallet contract would accept the signature for this operation and key.
// It checks what OpenZeppelin's WebAuthn.verify checks, with user verification required.
// It never throws: anything unexpected is a refusal.
export function verifyOperationSignature(
  operation: UserOperation<'0.9'>,
  publicKey: { x: Hex; y: Hex },
): boolean {
  try {
    const decoded = decodeWebAuthnSignature(operation.signature)
    if (!decoded) return false
    const { r, s, challengeIndex, typeIndex, authenticatorData, clientDataJSON } = decoded

    if (!isScalar(r) || !isScalar(s)) return false
    // High s is refused, as the contract refuses it.
    if (s > P256_HALF_N) return false

    const flags = flagsOf(authenticatorData)
    if (flags === undefined) return false
    if ((flags & FLAG_USER_PRESENT) === 0) return false
    if ((flags & FLAG_USER_VERIFIED) === 0) return false
    if ((flags & FLAG_BACKUP_ELIGIBLE) === 0 && (flags & FLAG_BACKED_UP) !== 0) return false

    const challenge = getOperationHash(operation)
    if (!indexesPointAtChallengeAndType(clientDataJSON, challengeIndex, typeIndex, challenge)) {
      return false
    }

    return WebAuthnP256.verify({
      challenge,
      metadata: {
        authenticatorData,
        clientDataJSON,
        challengeIndex: Number(challengeIndex),
        typeIndex: Number(typeIndex),
      },
      // 4 marks an uncompressed key, which is the form a passkey gives.
      publicKey: { prefix: 4, x: BigInt(publicKey.x), y: BigInt(publicKey.y) },
      signature: { r, s },
      userVerification: 'required',
    })
  } catch {
    return false
  }
}
