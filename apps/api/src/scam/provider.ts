import type { Address } from 'viem'

// One source of scam reports. Each provider answers for one address.
export interface ScamProvider {
  name: string
  // The signal fires when the service's timeout is up. A provider should then stop its outside request.
  check(address: Address, signal: AbortSignal): Promise<ProviderResult>
}

export type ProviderResult =
  | { status: 'flagged'; reasons: string[]; sources: string[] }
  | { status: 'not_reported' }
  | { status: 'unavailable' }

// The answer for a provider that could not be asked or did not answer in time.
export const UNAVAILABLE: ProviderResult = { status: 'unavailable' }

// The list of every provider the scam check asks.
export const SCAM_PROVIDERS = Symbol('SCAM_PROVIDERS')
