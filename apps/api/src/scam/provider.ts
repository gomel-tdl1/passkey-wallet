import type { Address } from 'viem'

// One source of scam reports. Each provider answers for one address.
export interface ScamProvider {
  name: string
  check(address: Address): Promise<ProviderResult>
}

export type ProviderResult =
  | { status: 'flagged'; reasons: string[]; sources: string[] }
  | { status: 'not_reported' }
  | { status: 'unavailable' }

// The answer for a provider that could not be asked or did not answer in time.
export const UNAVAILABLE: ProviderResult = { status: 'unavailable' }

// The list of every provider the scam check asks.
export const SCAM_PROVIDERS = Symbol('SCAM_PROVIDERS')
