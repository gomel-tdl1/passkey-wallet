import {
  encodeWebAuthnSignature,
  getOperationHash,
  type WebAuthnResult,
} from '@passkey-wallet/shared'
import { WebAuthnP256 } from 'ox'
import type { Hex } from 'viem'
import type { UserOperation } from 'viem/account-abstraction'

export type SignedChallenge = { passkeyId: string; result: WebAuthnResult }

// Asks the passkey to sign the challenge. Without a credential ID, the browser offers the discoverable
// passkeys of this site, which is how "Open my wallet" finds the visitor's wallet.
export async function signChallenge(
  challenge: Hex,
  credentialId?: string,
): Promise<SignedChallenge> {
  const response = await WebAuthnP256.sign({
    challenge,
    credentialId,
    rpId: window.location.hostname,
    userVerification: 'required',
  })
  return {
    passkeyId: response.id,
    result: { metadata: response.metadata, signature: response.signature },
  }
}

// The signature the wallet expects for this operation. The challenge is the EntryPoint's hash of it.
export async function signOperation(
  operation: UserOperation<'0.9'>,
  credentialId: string,
): Promise<Hex> {
  const { result } = await signChallenge(getOperationHash(operation), credentialId)
  return encodeWebAuthnSignature(result)
}
