import { WebAuthnP256 } from 'ox'
import { pad, toHex } from 'viem'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createPasskey,
  isPasskeyCancelled,
  isPasskeySupported,
} from '@/shared/lib/passkey/index.ts'

vi.mock('ox', async (importOriginal) => {
  const actual = await importOriginal<typeof import('ox')>()
  return { ...actual, WebAuthnP256: { ...actual.WebAuthnP256, createCredential: vi.fn() } }
})

type Credential = Awaited<ReturnType<typeof WebAuthnP256.createCredential>>

const USER_ID_BYTES = 16

function credentialWith(x: bigint, y: bigint): Credential {
  return {
    id: 'credential-id',
    publicKey: { prefix: 4, x, y },
  } as unknown as Credential
}

// The options that createPasskey gave to ox in one call.
function creationOptions(callIndex: number) {
  const [options] = vi.mocked(WebAuthnP256.createCredential).mock.calls[callIndex] ?? []
  if (!options) throw new Error('createCredential was not called')
  return options
}

beforeEach(() => {
  vi.mocked(WebAuthnP256.createCredential).mockResolvedValue(credentialWith(1n, 2n))
})

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('isPasskeySupported', () => {
  it('is false when the browser has no WebAuthn', () => {
    vi.stubGlobal('PublicKeyCredential', undefined)

    expect(isPasskeySupported()).toBe(false)
  })

  it('is true when the browser has WebAuthn', () => {
    vi.stubGlobal('PublicKeyCredential', class {})

    expect(isPasskeySupported()).toBe(true)
  })
})

describe('createPasskey', () => {
  it('gives the browser a random 16-byte user ID, which differs between passkeys', async () => {
    await createPasskey()
    await createPasskey()

    const first = creationOptions(0).user?.id
    const second = creationOptions(1).user?.id
    expect(first).toBeInstanceOf(Uint8Array)
    expect(first).toHaveLength(USER_ID_BYTES)
    expect(second).not.toEqual(first)
  })

  it('asks for a discoverable passkey with user verification, on this site', async () => {
    await createPasskey()

    const options = creationOptions(0)
    expect(options.authenticatorSelection).toMatchObject({
      residentKey: 'required',
      userVerification: 'required',
    })
    expect(options.rp?.id).toBe(window.location.hostname)
  })

  it('returns the credential ID and the public key coordinates as 32-byte hex', async () => {
    const x = 1n
    const y = 2n
    vi.mocked(WebAuthnP256.createCredential).mockResolvedValue(credentialWith(x, y))

    const passkey = await createPasskey()

    expect(passkey).toEqual({
      passkeyId: 'credential-id',
      publicKeyX: pad(toHex(x), { size: 32 }),
      publicKeyY: pad(toHex(y), { size: 32 }),
    })
  })
})

describe('isPasskeyCancelled', () => {
  it('is true for the browser error that a closed or declined prompt gives', () => {
    const declined = new DOMException('The operation was not allowed.', 'NotAllowedError')

    expect(isPasskeyCancelled(declined)).toBe(true)
  })

  it('is true when ox wraps that error, which it does for every sign request', () => {
    const declined = new DOMException('The operation was not allowed.', 'NotAllowedError')
    const wrapped = new Error('Failed to request credential.', { cause: declined })

    expect(isPasskeyCancelled(wrapped)).toBe(true)
  })

  it('is false for other errors', () => {
    const other = new DOMException('The authenticator is missing.', 'InvalidStateError')

    expect(isPasskeyCancelled(new Error('Failed', { cause: other }))).toBe(false)
    expect(isPasskeyCancelled(new Error('Failed'))).toBe(false)
  })
})
