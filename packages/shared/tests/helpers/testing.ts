import { P256, WebAuthnP256 } from 'ox'
import type { Hex } from 'viem'
import { coordinateToHex } from '../../src/keys.ts'
import type { WebAuthnResult } from '../../src/signature.ts'

// Encoders that skip the checks of encodeWebAuthnSignature, so tests can build signatures the wallet
// must refuse. The production entry point does not export them.
export {
  encodeWebAuthnSignatureFields,
  WEBAUTHN_SIGNATURE_PARAMETERS,
  webAuthnSignatureFields,
} from '../../src/signature.ts'

// Test helpers for every package, imported as '@passkey-wallet/shared/testing'. The app never uses
// them: they create keys in memory, which the server must never hold.

// A passkey made in memory. Only the test signs with it; the server sees just x and y.
export type TestPasskey = { privateKey: Hex; x: Hex; y: Hex }

export function newPasskey(): TestPasskey {
  const privateKey = P256.randomPrivateKey()
  const publicKey = P256.getPublicKey({ privateKey })
  return {
    privateKey,
    x: coordinateToHex(publicKey.x),
    y: coordinateToHex(publicKey.y),
  }
}

// Authenticator flags: bit 0 is "user present", bit 2 is "user verified". A browser passkey with
// Face ID or Touch ID sets both.
export const USER_PRESENT_AND_VERIFIED = 0x05
export const USER_PRESENT_ONLY = 0x01

// Signs the challenge the way a browser passkey on http://localhost does.
export function signChallenge(
  privateKey: Hex,
  challenge: Hex,
  flag: number = USER_PRESENT_AND_VERIFIED,
): WebAuthnResult {
  const { metadata, payload } = WebAuthnP256.getSignPayload({
    challenge,
    origin: 'http://localhost',
    rpId: 'localhost',
    flag,
  })
  const { r, s } = P256.sign({ payload, privateKey, hash: true })
  return { metadata, signature: { r, s } }
}

// Gas limits and fees for test operations. The local EntryPoint accepts them for a plain transfer.
export const TEST_GAS_AND_FEES = {
  gas: { callGasLimit: 300_000n, verificationGasLimit: 1_000_000n, preVerificationGas: 100_000n },
  fees: { maxFeePerGas: 2_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n },
}
