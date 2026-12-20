import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ScamCheckOutcome } from '../../src/scam/decide.ts'
import type { ProviderResult } from '../../src/scam/provider.ts'
import { ScamChecksService } from '../../src/scam/scam-checks.service.ts'
import { FakeClock, FakeScamProvider } from '../helpers/fakes.ts'
import { FLAGGED_FOR_PHISHING, NOT_REPORTED, SAMPLE_ADDRESS } from '../helpers/scam.ts'

const DEMO_FLAG: ProviderResult = {
  status: 'flagged',
  reasons: ['Demo reason'],
  sources: ['Demo source'],
}

afterEach(() => vi.useRealTimers())

// A provider that never answers.
function silentProvider(name: string): FakeScamProvider {
  const provider = new FakeScamProvider(name, NOT_REPORTED)
  provider.answer = () => new Promise<ProviderResult>(() => {})
  return provider
}

describe('ScamChecksService', () => {
  it('gives up on a provider after exactly 3 seconds', async () => {
    vi.useFakeTimers()
    const goplus = silentProvider('GoPlus')
    const demo = new FakeScamProvider('Demo list', NOT_REPORTED)
    const service = new ScamChecksService([goplus, demo], new FakeClock())
    let outcome: ScamCheckOutcome | undefined
    service.check(SAMPLE_ADDRESS).then((answer) => {
      outcome = answer
    })

    await vi.advanceTimersByTimeAsync(2_999)
    expect(outcome).toBeUndefined()

    await vi.advanceTimersByTimeAsync(1)
    expect(outcome).toEqual({ decision: 'unknown', findings: [], unavailable: ['GoPlus'] })
  })

  it('leaves no timer behind when every provider answers', async () => {
    vi.useFakeTimers()
    const goplus = new FakeScamProvider('GoPlus', NOT_REPORTED)
    const demo = new FakeScamProvider('Demo list', NOT_REPORTED)
    const service = new ScamChecksService([goplus, demo], new FakeClock())

    await service.check(SAMPLE_ADDRESS)

    expect(vi.getTimerCount()).toBe(0)
  })

  it('lists findings in the order the providers are registered, not the order they answer', async () => {
    const goplus = new FakeScamProvider('GoPlus', FLAGGED_FOR_PHISHING)
    const demo = new FakeScamProvider('Demo list', DEMO_FLAG)
    let releaseGoplus: () => void = () => {}
    const goplusMayAnswer = new Promise<void>((resolve) => {
      releaseGoplus = resolve
    })
    goplus.answer = async () => {
      await goplusMayAnswer
      return FLAGGED_FOR_PHISHING
    }
    let markDemoAsked: () => void = () => {}
    const demoAsked = new Promise<void>((resolve) => {
      markDemoAsked = resolve
    })
    demo.answer = async () => {
      markDemoAsked()
      return DEMO_FLAG
    }
    const service = new ScamChecksService([goplus, demo], new FakeClock())

    const pending = service.check(SAMPLE_ADDRESS)
    await demoAsked
    releaseGoplus()
    const outcome = await pending

    expect(outcome.findings[0]?.provider).toBe('GoPlus')
    expect(outcome.findings[1]?.provider).toBe('Demo list')
  })
})
