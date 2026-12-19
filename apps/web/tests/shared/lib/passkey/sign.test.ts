import {
  buildOperation,
  encodeWebAuthnSignature,
  getOperationHash,
  verifyOperationSignature,
} from '@passkey-wallet/shared'
import {
  newPasskey,
  signChallenge as signWithTestKey,
  TEST_GAS_AND_FEES,
} from '@passkey-wallet/shared/testing'
import { WebAuthnP256 } from 'ox'
import { type Hex, pad } from 'viem'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { signChallenge, signOperation } from '@/shared/lib/passkey/index.ts'

vi.mock('ox', async (importOriginal) => {
  const actual = await importOriginal<typeof import('ox')>()
  return { ...actual, WebAuthnP256: { ...actual.WebAuthnP256, sign: vi.fn() } }
})

const CREDENTIAL_ID = 'credential-id'
const CHALLENGE = pad('0x2a', { size: 32 })

afterEach(() => {
  vi.clearAllMocks()
})

// What the browser's passkey returns for a signature over the challenge, as ox reports it.
function signedResponseOf(privateKey: Hex, challenge: Hex) {
  const { metadata, signature } = signWithTestKey(privateKey, challenge)
  return { id: CREDENTIAL_ID, metadata, signature, raw: {} }
}

describe('signChallenge', () => {
  it('asks for user verification, on this site, and offers the discoverable passkeys without an ID', async () => {
    const key = newPasskey()
    vi.mocked(WebAuthnP256.sign).mockResolvedValue(
      signedResponseOf(key.privateKey, CHALLENGE) as never,
    )

    await signChallenge(CHALLENGE)

    const options = vi.mocked(WebAuthnP256.sign).mock.calls[0]?.[0]
    expect(options).toMatchObject({
      challenge: CHALLENGE,
      rpId: window.location.hostname,
      userVerification: 'required',
    })
    expect(options?.credentialId).toBeUndefined()
  })

  it('returns the credential ID the browser used and the signature as the wallet reads it', async () => {
    const key = newPasskey()
    vi.mocked(WebAuthnP256.sign).mockResolvedValue(
      signedResponseOf(key.privateKey, CHALLENGE) as never,
    )

    const { passkeyId, result } = await signChallenge(CHALLENGE)

    expect(passkeyId).toBe(CREDENTIAL_ID)
    expect(result.signature.r).toBeTypeOf('bigint')
    expect(result.metadata.clientDataJSON).toContain('"challenge"')
  })
})

describe('signOperation', () => {
  it('signs the EntryPoint hash of the operation with the given credential ID', async () => {
    const key = newPasskey()
    const operation = buildOperation({
      sender: `0x${'aa'.repeat(20)}`,
      nonce: 0n,
      to: `0x${'bb'.repeat(20)}`,
      value: 1n,
      ...TEST_GAS_AND_FEES,
    })
    const hash = getOperationHash(operation)
    vi.mocked(WebAuthnP256.sign).mockResolvedValue(signedResponseOf(key.privateKey, hash) as never)

    const signature = await signOperation(operation, 'passkey-1')

    const options = vi.mocked(WebAuthnP256.sign).mock.calls[0]?.[0]
    expect(options).toMatchObject({ challenge: hash, credentialId: 'passkey-1' })
    expect(verifyOperationSignature({ ...operation, signature }, { x: key.x, y: key.y })).toBe(true)
    expect(signature).toBe(encodeWebAuthnSignature(signWithTestKey(key.privateKey, hash)))
  })
})
