import { p256 } from '@noble/curves/p256'
import { z } from 'zod'

// base64url, as WebAuthn gives credential IDs. 1366 characters is the longest we accept.
export const passkeyIdSchema = z
  .string()
  .min(1)
  .max(1366)
  .regex(/^[A-Za-z0-9_-]+$/)

const coordinateSchema = z.string().regex(/^0x[0-9a-fA-F]{64}$/)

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
    publicKeyX: coordinateSchema,
    publicKeyY: coordinateSchema,
  })
  .refine((body) => isOnCurve(body.publicKeyX, body.publicKeyY), {
    message: 'The public key is not a point on the P-256 curve',
    path: ['publicKeyY'],
  })

export type CreateWalletInput = z.infer<typeof createWalletSchema>
