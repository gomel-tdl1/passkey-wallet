import { P256, WebAuthnP256 } from 'ox'
import { encodeAbiParameters, type Hex, pad, toHex } from 'viem'

export type Passkey = {
  x: Hex
  y: Hex
  sign(challenge: Hex, options?: { userVerified?: boolean }): Hex
}

// Creates a passkey with a random key that exists only in memory.
// sign() returns the ABI encoding of WebAuthnAuth, the signature format that the wallet expects.
export function createPasskey(): Passkey {
  const privateKey = P256.randomPrivateKey()
  const publicKey = P256.getPublicKey({ privateKey })

  return {
    x: pad(toHex(publicKey.x), { size: 32 }),
    y: pad(toHex(publicKey.y), { size: 32 }),
    sign(challenge, options = {}) {
      // Flag 5 means "user present" (bit 0) and "user verified" (bit 2). Flag 1 means present only.
      const flag = options.userVerified === false ? 1 : 5
      const { metadata, payload } = WebAuthnP256.getSignPayload({
        challenge,
        origin: 'http://localhost',
        rpId: 'localhost',
        flag,
      })
      const { r, s } = P256.sign({ payload, privateKey, hash: true })
      const { challengeIndex, typeIndex } = metadata
      if (challengeIndex === undefined || typeIndex === undefined) {
        throw new Error('getSignPayload did not return the client data indexes')
      }

      return encodeAbiParameters(
        [
          { type: 'bytes32' },
          { type: 'bytes32' },
          { type: 'uint256' },
          { type: 'uint256' },
          { type: 'bytes' },
          { type: 'string' },
        ],
        [
          pad(toHex(r), { size: 32 }),
          pad(toHex(s), { size: 32 }),
          BigInt(challengeIndex),
          BigInt(typeIndex),
          metadata.authenticatorData,
          metadata.clientDataJSON,
        ],
      )
    },
  }
}
