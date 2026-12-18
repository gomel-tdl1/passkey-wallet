import { encodeWebAuthnSignatureFields, webAuthnSignatureFields } from '@passkey-wallet/shared'
import {
  newPasskey,
  signChallenge,
  USER_PRESENT_AND_VERIFIED,
  USER_PRESENT_ONLY,
} from '@passkey-wallet/shared/testing'
import type { Hex } from 'viem'

export type Passkey = {
  x: Hex
  y: Hex
  sign(challenge: Hex, options?: { userVerified?: boolean }): Hex
}

// Creates a passkey with a random key that exists only in memory.
// sign() returns the ABI encoding of WebAuthnAuth, the signature format that the wallet expects. The
// signature is encoded exactly as signed, without the low-s conversion of encodeWebAuthnSignature,
// so these tests see what the contract itself accepts.
export function createPasskey(): Passkey {
  const { privateKey, x, y } = newPasskey()

  return {
    x,
    y,
    sign(challenge, options = {}) {
      const flag = options.userVerified === false ? USER_PRESENT_ONLY : USER_PRESENT_AND_VERIFIED
      const result = signChallenge(privateKey, challenge, flag)
      return encodeWebAuthnSignatureFields(webAuthnSignatureFields(result))
    },
  }
}
