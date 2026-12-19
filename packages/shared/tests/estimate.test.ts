import { expect, it } from 'vitest'
import { estimationSignature } from '../src/estimate.ts'
import { decodeWebAuthnSignature, encodeWebAuthnSignature } from '../src/index.ts'
import { newPasskey, signChallenge } from './helpers/testing.ts'

const ORIGIN = 'http://localhost'
const CHALLENGE = `0x${'2a'.repeat(32)}` as const

it('is a signature the wallet can decode, with user presence and verification set', () => {
  const fields = decodeWebAuthnSignature(estimationSignature(ORIGIN))

  expect(fields).toBeDefined()
  const flagsByte = fields?.authenticatorData.slice(2 + 2 * 32, 2 + 2 * 33)
  expect(flagsByte).toBe('05')
})

it('is as long as a real passkey signature for the same origin, so the fee for its bytes is right', () => {
  const real = encodeWebAuthnSignature(signChallenge(newPasskey().privateKey, CHALLENGE))

  expect(estimationSignature(ORIGIN).length).toBe(real.length)
})
