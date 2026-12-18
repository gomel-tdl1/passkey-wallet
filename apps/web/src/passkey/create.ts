import { coordinateToHex } from '@passkey-wallet/shared'
import { WebAuthnP256 } from 'ox'
import type { Hex } from 'viem'
import { randomBytes, randomChallenge } from './random.ts'

// A random user ID per passkey, never derived from a name, so the ID reveals nothing about the visitor.
const USER_ID_BYTES = 16
// The name the device shows in its prompt. It identifies nobody.
const PASSKEY_NAME = 'Passkey wallet'

export type NewPasskey = { passkeyId: string; publicKeyX: Hex; publicKeyY: Hex }

// Creates a discoverable passkey that requires user verification. The browser's prompt is Face ID,
// Touch ID or a PIN. Only the public key leaves this page.
export async function createPasskey(): Promise<NewPasskey> {
  const credential = await WebAuthnP256.createCredential({
    name: PASSKEY_NAME,
    rp: { id: window.location.hostname, name: PASSKEY_NAME },
    user: { id: randomBytes(USER_ID_BYTES), name: PASSKEY_NAME, displayName: PASSKEY_NAME },
    challenge: randomChallenge(),
    authenticatorSelection: {
      residentKey: 'required',
      requireResidentKey: true,
      userVerification: 'required',
    },
  })

  return {
    passkeyId: credential.id,
    publicKeyX: coordinateToHex(credential.publicKey.x),
    publicKeyY: coordinateToHex(credential.publicKey.y),
  }
}
