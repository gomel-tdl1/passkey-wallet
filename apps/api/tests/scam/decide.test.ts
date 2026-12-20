import { describe, expect, it } from 'vitest'
import { decide } from '../../src/scam/decide.ts'

const flagged = {
  status: 'flagged' as const,
  reasons: ['Reported for stealing attacks'],
  sources: ['SlowMist', 'GoPlus'],
}
const notReported = { status: 'not_reported' as const }
const unavailable = { status: 'unavailable' as const }
const demoFlagged = {
  status: 'flagged' as const,
  reasons: ['Sample scam address for trying the warning. Sending here loses the ETH.'],
  sources: ['Passkey Wallet demo list'],
}

describe('decide', () => {
  it('is scam when one provider flags it', () => {
    const outcome = decide([
      { provider: 'GoPlus', result: flagged },
      { provider: 'Demo list', result: notReported },
    ])

    expect(outcome).toEqual({
      decision: 'scam',
      findings: [
        {
          provider: 'GoPlus',
          reasons: ['Reported for stealing attacks'],
          sources: ['SlowMist', 'GoPlus'],
        },
      ],
      unavailable: [],
    })
  })

  it('is scam when one flags it and another is unavailable', () => {
    const outcome = decide([
      { provider: 'GoPlus', result: unavailable },
      { provider: 'Demo list', result: demoFlagged },
    ])

    expect(outcome).toEqual({
      decision: 'scam',
      findings: [
        {
          provider: 'Demo list',
          reasons: ['Sample scam address for trying the warning. Sending here loses the ETH.'],
          sources: ['Passkey Wallet demo list'],
        },
      ],
      unavailable: ['GoPlus'],
    })
  })

  it('lists every provider that flags it, in order', () => {
    const outcome = decide([
      { provider: 'GoPlus', result: flagged },
      { provider: 'Demo list', result: demoFlagged },
    ])

    expect(outcome).toEqual({
      decision: 'scam',
      findings: [
        {
          provider: 'GoPlus',
          reasons: ['Reported for stealing attacks'],
          sources: ['SlowMist', 'GoPlus'],
        },
        {
          provider: 'Demo list',
          reasons: ['Sample scam address for trying the warning. Sending here loses the ETH.'],
          sources: ['Passkey Wallet demo list'],
        },
      ],
      unavailable: [],
    })
  })

  it('is unknown when none flag it and one is unavailable', () => {
    const outcome = decide([
      { provider: 'GoPlus', result: unavailable },
      { provider: 'Demo list', result: notReported },
    ])

    expect(outcome).toEqual({ decision: 'unknown', findings: [], unavailable: ['GoPlus'] })
  })

  it('is not_reported when all answer and none flag it', () => {
    const outcome = decide([
      { provider: 'GoPlus', result: notReported },
      { provider: 'Demo list', result: notReported },
    ])

    expect(outcome).toEqual({ decision: 'not_reported', findings: [], unavailable: [] })
  })

  it('is unknown when there are no providers', () => {
    expect(decide([])).toEqual({ decision: 'unknown', findings: [], unavailable: [] })
  })
})
