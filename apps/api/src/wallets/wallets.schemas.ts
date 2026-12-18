import { p256 } from '@noble/curves/p256'
import { z } from 'zod'
import { bytes32Schema } from '../common/hex.schemas.ts'

// WebAuthn allows credential IDs of at most 1023 bytes. Base64url stores 6 bits per character, so
// 1023 bytes = 1023 * 8 / 6 = 1364 characters (no padding).
const MAX_CREDENTIAL_ID_BYTES = 1023
const BITS_PER_BYTE = 8
const BITS_PER_BASE64_CHARACTER = 6
const MAX_PASSKEY_ID_LENGTH = Math.ceil(
  (MAX_CREDENTIAL_ID_BYTES * BITS_PER_BYTE) / BITS_PER_BASE64_CHARACTER,
)

// base64url, as WebAuthn gives credential IDs.
export const passkeyIdSchema = z
  .string()
  .min(1)
  .max(MAX_PASSKEY_ID_LENGTH)
  .regex(/^[A-Za-z0-9_-]+$/)

// True only for a point that lies on the P-256 curve.
function isOnCurve(x: string, y: string): boolean {
  try {
    p256.ProjectivePoint.fromAffine({ x: BigInt(x), y: BigInt(y) }).assertValidity()
    return true
  } catch {
    return false
  }
}

export const createWalletSchema = z
  .strictObject({
    passkeyId: passkeyIdSchema,
    publicKeyX: bytes32Schema,
    publicKeyY: bytes32Schema,
  })
  .refine((body) => isOnCurve(body.publicKeyX, body.publicKeyY), {
    message: 'The public key is not a point on the P-256 curve',
    path: ['publicKeyY'],
  })

export type CreateWalletInput = z.infer<typeof createWalletSchema>
