import type { WalletRecord } from '@passkey-wallet/shared'
import {
  decodeWebAuthnSignature,
  encodeWebAuthnSignature,
  verifyChallengeSignature,
  type WebAuthnResult,
} from '@passkey-wallet/shared'
import { type Hex, toHex } from 'viem'
import { ApiError, findWallet } from '../api/wallets.ts'
import { signChallenge } from '../passkey/index.ts'
import { randomBytes } from '../passkey/random.ts'

// A fresh challenge per attempt, so an old signature cannot be replayed.
const CHALLENGE_BYTES = 32
const NOT_FOUND = 404

export type OpenOutcome =
  { opened: true; wallet: WalletRecord } | { opened: false; reason: 'no-wallet' | 'bad-signature' }

// The page checks the signature against the public key it saved, before it opens the wallet. The
// signature goes through the same encoding the wallet reads, so the check matches what the wallet does.
function signedByStoredKey(challenge: Hex, result: WebAuthnResult, wallet: WalletRecord): boolean {
  const fields = decodeWebAuthnSignature(encodeWebAuthnSignature(result))
  if (!fields) return false
  return verifyChallengeSignature(challenge, fields, {
    x: wallet.publicKeyX,
    y: wallet.publicKeyY,
  })
}

// Throws when the visitor cancels the prompt or the server cannot be reached. The caller decides
// what to show for those.
export async function openWallet(): Promise<OpenOutcome> {
  const challenge = toHex(randomBytes(CHALLENGE_BYTES))
  const { passkeyId, result } = await signChallenge(challenge)

  let wallet: WalletRecord
  try {
    wallet = await findWallet(passkeyId)
  } catch (error) {
    if (error instanceof ApiError && error.status === NOT_FOUND) {
      return { opened: false, reason: 'no-wallet' }
    }
    throw error
  }

  if (!signedByStoredKey(challenge, result, wallet)) {
    return { opened: false, reason: 'bad-signature' }
  }
  return { opened: true, wallet }
}
