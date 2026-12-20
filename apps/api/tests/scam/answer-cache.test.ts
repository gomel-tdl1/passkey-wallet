import type { Address } from 'viem'
import { describe, expect, it } from 'vitest'
import { ProviderAnswerCache } from '../../src/scam/answer-cache.ts'
import type { ProviderResult } from '../../src/scam/provider.ts'
import { FakeClock } from '../helpers/fakes.ts'

const ADDRESS = `0x${'ab'.repeat(20)}` as Address
const UPPER_ADDRESS = `0x${'AB'.repeat(20)}` as Address
const OTHER_ADDRESS = `0x${'cd'.repeat(20)}` as Address
const NOT_REPORTED: ProviderResult = { status: 'not_reported' }
const PHISHING: ProviderResult = {
  status: 'flagged',
  reasons: ['Reported for phishing'],
  sources: ['SlowMist'],
}
const UNAVAILABLE: ProviderResult = { status: 'unavailable' }
const TEN_MINUTES_MS = 600_000

describe('ProviderAnswerCache', () => {
  it('has no answer before one is set', () => {
    const cache = new ProviderAnswerCache(new FakeClock())

    expect(cache.get('GoPlus', ADDRESS)).toBeUndefined()
  })

  it('keeps not_reported and flagged answers', () => {
    const cache = new ProviderAnswerCache(new FakeClock())
    cache.set('GoPlus', ADDRESS, NOT_REPORTED)
    cache.set('Demo list', ADDRESS, PHISHING)

    expect(cache.get('GoPlus', ADDRESS)).toEqual(NOT_REPORTED)
    expect(cache.get('Demo list', ADDRESS)).toEqual(PHISHING)
  })

  it('finds an answer whatever the letter case of the address', () => {
    const cache = new ProviderAnswerCache(new FakeClock())
    cache.set('GoPlus', UPPER_ADDRESS, PHISHING)

    expect(cache.get('GoPlus', ADDRESS)).toEqual(PHISHING)
  })

  it("keeps each provider's answer apart", () => {
    const cache = new ProviderAnswerCache(new FakeClock())
    cache.set('GoPlus', ADDRESS, PHISHING)

    expect(cache.get('Demo list', ADDRESS)).toBeUndefined()
  })

  it('never keeps an unavailable answer', () => {
    const cache = new ProviderAnswerCache(new FakeClock())
    cache.set('GoPlus', ADDRESS, UNAVAILABLE)

    expect(cache.get('GoPlus', ADDRESS)).toBeUndefined()
    expect(cache.size).toBe(0)
  })

  it('keeps an answer for 10 minutes and no longer', () => {
    const clock = new FakeClock()
    const cache = new ProviderAnswerCache(clock)
    cache.set('GoPlus', ADDRESS, PHISHING)

    clock.advance(TEN_MINUTES_MS - 1)
    expect(cache.get('GoPlus', ADDRESS)).toEqual(PHISHING)

    clock.advance(1)
    expect(cache.get('GoPlus', ADDRESS)).toBeUndefined()
    expect(cache.size).toBe(0)
  })

  it('drops expired answers when a new one is set', () => {
    const clock = new FakeClock()
    const cache = new ProviderAnswerCache(clock)
    cache.set('GoPlus', ADDRESS, PHISHING)

    clock.advance(TEN_MINUTES_MS)
    cache.set('GoPlus', OTHER_ADDRESS, NOT_REPORTED)

    expect(cache.size).toBe(1)
  })
})
