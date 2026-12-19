import { Base64, WebAuthnP256 } from 'ox'
import { decodeAbiParameters, type Hex } from 'viem'
import type { UserOperation } from 'viem/account-abstraction'
import { HEX_CHARS_PER_BYTE, HEX_PREFIX, HEX_RADIX } from './hex.ts'
import { getOperationHash } from './operation.ts'
import {
  encodeWebAuthnSignatureFields,
  isP256Scalar,
  P256_HALF_N,
  WEBAUTHN_SIGNATURE_PARAMETERS,
  type WebAuthnSignatureFields,
} from './signature.ts'

export type DecodedWebAuthnSignature = WebAuthnSignatureFields

// The inverse of encodeWebAuthnSignature. Returns undefined unless the bytes are exactly one
// encoding, with no trailing or odd data. s is read as given, without the conversion to low s.
export function decodeWebAuthnSignature(signature: Hex): DecodedWebAuthnSignature | undefined {
  try {
    const [r, s, challengeIndex, typeIndex, authenticatorData, clientDataJSON] =
      decodeAbiParameters(WEBAUTHN_SIGNATURE_PARAMETERS, signature)
    const decoded = {
      r: BigInt(r),
      s: BigInt(s),
      challengeIndex,
      typeIndex,
      authenticatorData,
      clientDataJSON,
    }
    const encodedAgain = encodeWebAuthnSignatureFields(decoded)
    return encodedAgain.toLowerCase() === signature.toLowerCase() ? decoded : undefined
  } catch {
    return undefined
  }
}

const utf8 = new TextEncoder()

// The field the wallet looks for at typeIndex: "type":"webauthn.get" is 21 bytes.
const TYPE_FIELD = utf8.encode('"type":"webauthn.get"')

// Authenticator data starts with a 32-byte rpIdHash, then one byte of flags, then a 4-byte counter.
const RP_ID_HASH_BYTES = 32
const FLAGS_BYTES = 1
const SIGN_COUNT_BYTES = 4
const FLAGS_INDEX = RP_ID_HASH_BYTES
const MIN_AUTHENTICATOR_DATA_BYTES = RP_ID_HASH_BYTES + FLAGS_BYTES + SIGN_COUNT_BYTES
const FLAG_USER_PRESENT = 0x01
const FLAG_USER_VERIFIED = 0x04
const FLAG_BACKUP_ELIGIBLE = 0x08
const FLAG_BACKED_UP = 0x10

function byteLength(hex: Hex): number {
  return (hex.length - HEX_PREFIX.length) / HEX_CHARS_PER_BYTE
}

function byteAt(hex: Hex, index: number): number {
  const start = HEX_PREFIX.length + index * HEX_CHARS_PER_BYTE
  return Number.parseInt(hex.slice(start, start + HEX_CHARS_PER_BYTE), HEX_RADIX)
}

// SEC 1 marks an uncompressed point (x and y both given) with the prefix byte 4. A passkey gives its
// public key in that form.
const UNCOMPRESSED_POINT_PREFIX = 4

// The flags byte of the authenticator data. Undefined if the data is too short to have one.
function flagsOf(authenticatorData: Hex): number | undefined {
  if (byteLength(authenticatorData) < MIN_AUTHENTICATOR_DATA_BYTES) return undefined
  return byteAt(authenticatorData, FLAGS_INDEX)
}

// The wallet requires user presence and user verification, and refuses "backed up" without
// "backup eligible", which no real authenticator sends.
function hasRequiredFlags(flags: number): boolean {
  if ((flags & FLAG_USER_PRESENT) === 0) return false
  if ((flags & FLAG_USER_VERIFIED) === 0) return false
  const backedUpButNotEligible =
    (flags & FLAG_BACKUP_ELIGIBLE) === 0 && (flags & FLAG_BACKED_UP) !== 0
  return !backedUpButNotEligible
}

// The checks the wallet makes before the curve math: r and s in range, a low s, and the flags.
// High s is refused, as the contract refuses it.
function passesWalletPrechecks(signature: DecodedWebAuthnSignature): boolean {
  const { r, s, authenticatorData } = signature
  if (!isP256Scalar(r) || !isP256Scalar(s) || s > P256_HALF_N) return false
  const flags = flagsOf(authenticatorData)
  return flags !== undefined && hasRequiredFlags(flags)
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
  signature: DecodedWebAuthnSignature,
  challenge: Hex,
): boolean {
  const bytes = utf8.encode(signature.clientDataJSON)
  const encodedChallenge = Base64.fromHex(challenge, { pad: false, url: true })
  const expectedChallenge = utf8.encode(`"challenge":"${encodedChallenge}"`)
  return (
    bytesAtEqual(bytes, signature.typeIndex, TYPE_FIELD) &&
    bytesAtEqual(bytes, signature.challengeIndex, expectedChallenge)
  )
}

// True only when the wallet contract would accept this signature of the challenge by the key.
// It checks what OpenZeppelin's WebAuthn.verify checks, with user verification required.
// It never throws: anything unexpected is a refusal.
export function verifyChallengeSignature(
  challenge: Hex,
  signature: DecodedWebAuthnSignature,
  publicKey: { x: Hex; y: Hex },
): boolean {
  try {
    if (!passesWalletPrechecks(signature)) return false
    if (!indexesPointAtChallengeAndType(signature, challenge)) return false

    return WebAuthnP256.verify({
      challenge,
      metadata: {
        authenticatorData: signature.authenticatorData,
        clientDataJSON: signature.clientDataJSON,
        challengeIndex: Number(signature.challengeIndex),
        typeIndex: Number(signature.typeIndex),
      },
      publicKey: {
        prefix: UNCOMPRESSED_POINT_PREFIX,
        x: BigInt(publicKey.x),
        y: BigInt(publicKey.y),
      },
      signature: { r: signature.r, s: signature.s },
      userVerification: 'required',
    })
  } catch {
    return false
  }
}

// True only when the wallet contract would accept the signature for this operation and key.
// It never throws: anything unexpected is a refusal.
export function verifyOperationSignature(
  operation: UserOperation<'0.9'>,
  publicKey: { x: Hex; y: Hex },
): boolean {
  try {
    const signature = decodeWebAuthnSignature(operation.signature)
    if (!signature) return false

    return verifyChallengeSignature(getOperationHash(operation), signature, publicKey)
  } catch {
    return false
  }
}
