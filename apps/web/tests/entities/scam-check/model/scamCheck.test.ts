import { expect, it } from 'vitest'
import { parseScamCheck } from '@/entities/scam-check/model/scamCheck.ts'

const ADDRESS = `0x${'11'.repeat(20)}`
const NOT_REPORTED = { address: ADDRESS, decision: 'not_reported', findings: [], unavailable: [] }
const FLAGGED_FINDING = {
  provider: 'GoPlus',
  reasons: ['Reported for stealing attacks'],
  sources: ['SlowMist', 'GoPlus'],
}

it('reads a scam answer with its findings', () => {
  const answer = {
    address: ADDRESS,
    decision: 'scam',
    findings: [FLAGGED_FINDING],
    unavailable: [],
  }

  expect(parseScamCheck(answer)).toEqual(answer)
})

it('reads a not_reported answer with no findings', () => {
  expect(parseScamCheck(NOT_REPORTED)).toEqual(NOT_REPORTED)
})

it('reads an unknown answer with the providers that did not answer', () => {
  const answer = { address: ADDRESS, decision: 'unknown', findings: [], unavailable: ['GoPlus'] }

  expect(parseScamCheck(answer)).toEqual(answer)
})

it.each([
  ['a decision the page does not know', { ...NOT_REPORTED, decision: 'safe' }],
  ['missing findings', { address: ADDRESS, decision: 'not_reported', unavailable: [] }],
  [
    'a reason that is not text',
    { ...NOT_REPORTED, findings: [{ provider: 'GoPlus', reasons: [1], sources: [] }] },
  ],
  [
    'sources that are not a list',
    { ...NOT_REPORTED, findings: [{ provider: 'GoPlus', reasons: [], sources: 'SlowMist' }] },
  ],
  ['a finding without a provider', { ...NOT_REPORTED, findings: [{ reasons: [], sources: [] }] }],
  ['unavailable with a non-text item', { ...NOT_REPORTED, unavailable: [null] }],
  ['a malformed address', { ...NOT_REPORTED, address: '0x1234' }],
  ['null', null],
  ['text', 'scam'],
])('refuses %s', (_name, value) => {
  expect(parseScamCheck(value)).toBeUndefined()
})
