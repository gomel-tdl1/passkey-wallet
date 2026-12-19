import { type Hex, toHex } from 'viem'

const CHALLENGE_BYTES = 32

// Random bytes from the browser's secure generator, for user IDs and challenges.
export function randomBytes(byteCount: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(byteCount))
}

// A fresh challenge for one WebAuthn request, so an old signature cannot be replayed.
export function randomChallenge(): Hex {
  return toHex(randomBytes(CHALLENGE_BYTES))
}
