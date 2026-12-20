import type { Address } from 'viem'
import type { Clock } from '../common/clock.ts'
import type { ProviderResult } from './provider.ts'

// Answers are kept in memory for 10 minutes (spec 003, "kept in memory for 10 minutes").
const MINUTES_KEPT = 10
const MS_PER_MINUTE = 60_000
const ANSWER_LIFETIME_MS = MINUTES_KEPT * MS_PER_MINUTE

type StoredAnswer = { result: ProviderResult; storedAt: number }

// Keeps each provider's answer for each address. A Map keeps insertion order, so the oldest
// answers come first and expired ones can be dropped from the front.
export class ProviderAnswerCache {
  private readonly clock: Clock
  private readonly answers = new Map<string, StoredAnswer>()

  constructor(clock: Clock) {
    this.clock = clock
  }

  get(provider: string, address: Address): ProviderResult | undefined {
    const key = keyOf(provider, address)
    const stored = this.answers.get(key)
    if (!stored) return undefined
    if (this.isExpired(stored)) {
      this.answers.delete(key)
      return undefined
    }
    return stored.result
  }

  // An unavailable answer is never kept, so the next request asks the provider again.
  set(provider: string, address: Address, result: ProviderResult): void {
    if (result.status === 'unavailable') return
    this.dropExpired()
    const key = keyOf(provider, address)
    // Delete first, so a re-stored key moves to the end and the Map stays ordered by store time.
    this.answers.delete(key)
    this.answers.set(key, { result, storedAt: this.clock.now() })
  }

  get size(): number {
    return this.answers.size
  }

  private isExpired(stored: StoredAnswer): boolean {
    return this.clock.now() - stored.storedAt >= ANSWER_LIFETIME_MS
  }

  // Oldest first, so the first answer that is still fresh means the rest are fresh too.
  private dropExpired(): void {
    for (const [key, stored] of this.answers) {
      if (!this.isExpired(stored)) return
      this.answers.delete(key)
    }
  }
}

// Addresses are compared in lower case, so one answer serves every letter case.
function keyOf(provider: string, address: Address): string {
  return `${provider} ${address.toLowerCase()}`
}
