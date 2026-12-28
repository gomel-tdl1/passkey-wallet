import { Inject, Injectable } from '@nestjs/common'
import type { Address } from 'viem'
import { CLOCK, type Clock } from '../common/clock.ts'
import { ProviderAnswerCache } from './answer-cache.ts'
import { decide, type NamedProviderResult, type ScamCheckOutcome } from './decide.ts'
import { type ProviderResult, SCAM_PROVIDERS, type ScamProvider, UNAVAILABLE } from './provider.ts'

// A provider that has not answered after 3 seconds counts as unavailable (spec 003).
const PROVIDER_TIMEOUT_MS = 3_000

// Asks every provider at the same time and decides the answer. Every provider is asked, so a
// slow or broken one only costs its own answer.
@Injectable()
export class ScamChecksService {
  private readonly providers: ScamProvider[]
  private readonly cache: ProviderAnswerCache

  constructor(@Inject(SCAM_PROVIDERS) providers: ScamProvider[], @Inject(CLOCK) clock: Clock) {
    this.providers = providers
    this.cache = new ProviderAnswerCache(clock)
  }

  async check(address: Address): Promise<ScamCheckOutcome> {
    const results = await Promise.all(
      this.providers.map((provider) => this.resultFrom(provider, address)),
    )
    return decide(results)
  }

  // A cached answer is returned as it is. Only a fresh answer is stored, so its 10 minutes
  // start when the provider answered, not when it was last read.
  private async resultFrom(provider: ScamProvider, address: Address): Promise<NamedProviderResult> {
    const result =
      this.cache.get(provider.name, address) ?? (await this.askAndStore(provider, address))
    return { provider: provider.name, result }
  }

  private async askAndStore(provider: ScamProvider, address: Address): Promise<ProviderResult> {
    const fresh = await this.ask(provider, address)
    this.cache.set(provider.name, address, fresh)
    return fresh
  }

  // The timer is cleared in finally, so no timer is left behind once the provider answers.
  private async ask(provider: ScamProvider, address: Address): Promise<ProviderResult> {
    // The timeout aborts the signal, which cancels the provider's outside request.
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS)
    const aborted = new Promise<ProviderResult>((resolve) => {
      controller.signal.addEventListener('abort', () => resolve(UNAVAILABLE), { once: true })
    })
    // An async function turns a synchronous throw into a rejection, which counts as unavailable.
    const answer = async () => provider.check(address, controller.signal)
    try {
      return await Promise.race([answer().catch(() => UNAVAILABLE), aborted])
    } finally {
      clearTimeout(timer)
    }
  }
}
