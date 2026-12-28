import { expect, it } from 'vitest'
import type { ScamCheck } from '@/entities/scam-check/index.ts'
import { recipientViewOf } from '@/features/check-recipient/model/recipientView.ts'

const ADDRESS = `0x${'11'.repeat(20)}` as const
const FINDING = {
  provider: 'GoPlus',
  reasons: ['Reported for stealing attacks'],
  sources: ['SlowMist'],
}
const SCAM: ScamCheck = { address: ADDRESS, decision: 'scam', findings: [FINDING], unavailable: [] }
const UNKNOWN: ScamCheck = {
  address: ADDRESS,
  decision: 'unknown',
  findings: [],
  unavailable: ['GoPlus'],
}
const NOT_REPORTED: ScamCheck = {
  address: ADDRESS,
  decision: 'not_reported',
  findings: [],
  unavailable: [],
}

it('keeps the scam warning when a later refetch failed', () => {
  expect(recipientViewOf({ data: SCAM, isError: true })).toEqual({
    kind: 'scam',
    findings: [FINDING],
  })
})

it('shows unknown for an unknown answer', () => {
  expect(recipientViewOf({ data: UNKNOWN, isError: false })).toEqual({ kind: 'unknown' })
})

it('shows nothing for a not_reported answer', () => {
  expect(recipientViewOf({ data: NOT_REPORTED, isError: false })).toEqual({ kind: 'none' })
})

it('shows unknown when the check failed and there is no answer', () => {
  expect(recipientViewOf({ isError: true })).toEqual({ kind: 'unknown' })
})

it('shows nothing while the check is still running', () => {
  expect(recipientViewOf({ isError: false })).toEqual({ kind: 'none' })
})
