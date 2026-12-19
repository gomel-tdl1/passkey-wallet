import {
  decodeWebAuthnSignature,
  encodeWebAuthnSignature,
  verifyChallengeSignature,
  type WalletRecord,
  type WebAuthnResult,
} from '@passkey-wallet/shared'
import type { Hex } from 'viem'
import { findWallet } from '@/entities/wallet/index.ts'
import { isNotFound } from '@/shared/api/index.ts'
import { randomChallenge, signChallenge } from '@/shared/lib/passkey/index.ts'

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
  const challenge = randomChallenge()
  const { passkeyId, result } = await signChallenge(challenge)

  let wallet: WalletRecord
  try {
    wallet = await findWallet(passkeyId)
  } catch (error) {
    if (isNotFound(error)) return { opened: false, reason: 'no-wallet' }
    throw error
  }

  if (!signedByStoredKey(challenge, result, wallet)) {
    return { opened: false, reason: 'bad-signature' }
  }
  return { opened: true, wallet }
}
