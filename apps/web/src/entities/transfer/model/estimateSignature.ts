import { encodeWebAuthnSignature, type Hex } from '@passkey-wallet/shared'
import { WebAuthnP256 } from 'ox'
import { zeroHash } from 'viem'

// Authenticator flags: user present (bit 0) and user verified (bit 2), as Face ID or Touch ID sets them.
const USER_PRESENT_AND_VERIFIED = 0x05
// Any values in the curve's range work: the bundler does not check the signature while it estimates.
const PLACEHOLDER_SCALAR = 1n

// The signature the bundler sees while it estimates gas. The bundler's estimate does not fail on a
// signature that does not check out (Pimlico's docs), but the wallet's decoder needs a well-formed one.
// So this has the shape of a real passkey signature for the same origin: the same client data fields
// in the same order and the same length, so the bytes that the fee pays for are counted right. The
// real signature is made only after the gas is known, because the gas is part of what it signs.
export function estimationSignature(origin: string): Hex {
  const { metadata } = WebAuthnP256.getSignPayload({
    challenge: zeroHash,
    origin,
    rpId: new URL(origin).hostname,
    flag: USER_PRESENT_AND_VERIFIED,
  })
  return encodeWebAuthnSignature({
    metadata,
    signature: { r: PLACEHOLDER_SCALAR, s: PLACEHOLDER_SCALAR },
  })
}
