import { WebAuthnP256 } from 'ox'
import { type Hex, zeroHash } from 'viem'
import { encodeWebAuthnSignature } from './signature.ts'

// Authenticator flags: user present (bit 0) and user verified (bit 2), as Face ID or Touch ID sets them.
const USER_PRESENT_AND_VERIFIED = 0x05
// Any two values in the curve's range would do. 1 is the simplest.
const PLACEHOLDER_SCALAR = 1n

// Gas added to the bundler's estimate of verificationGasLimit. The bundler simulates with
// estimationSignature, whose challenge is zero, so the wallet's check stops before the P-256 math
// (OpenZeppelin compares the challenge first). packages/contracts/tests/estimate-padding.test.ts
// measures whole-call gas of validateUserOp on the local EntryPoint v0.9. Those figures include the
// base transaction cost and the calldata, so only the gaps matter: about 10,500 gas between a real
// check and the stand-in, and about 17,000 between the real-challenge path and the stand-in. The
// padding is 20,000, which covers the larger gap.
export const VERIFICATION_GAS_PADDING = 20_000n

// The signature the bundler sees while it estimates gas. Pimlico's docs ask for a signature that is
// "semi valid" and of the same length: validation must not revert on it. This one has the shape of a
// real passkey signature for the same origin, so the bytes that the fee pays for are counted right.
// It is not valid, so the wallet's check fails early and the estimate is lower than a real check
// would cost. VERIFICATION_GAS_PADDING covers that. The real signature is made only after the gas
// is known, because the gas is part of what is signed.
export function estimationSignature(origin: string, challenge: Hex = zeroHash): Hex {
  const { metadata } = WebAuthnP256.getSignPayload({
    challenge,
    origin,
    rpId: new URL(origin).hostname,
    flag: USER_PRESENT_AND_VERIFIED,
  })
  return encodeWebAuthnSignature({
    metadata,
    signature: { r: PLACEHOLDER_SCALAR, s: PLACEHOLDER_SCALAR },
  })
}
